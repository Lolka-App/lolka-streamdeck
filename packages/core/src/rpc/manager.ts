import { RpcClient, type RequestOptions } from "./client";
import { authorizeThenAuthenticate, type AuthStrategy } from "./auth";
import { defaultPorts, discover } from "./discovery";
import { RpcNotConnectedError } from "./errors";
import { SubscriptionManager, type ChannelEventName } from "./subscriptions";
import { createWsSocket, type SocketFactory } from "./transport-ws";
import type {
  ActiveStateData,
  RpcChannel,
  RpcCommandMap,
  RpcCommandName,
  RpcDispatchFrame,
  SpeakingData,
  UserStatus,
  VoiceConnectionStatusData,
  VoiceSettings,
  VoiceStateEntry,
} from "./types";
import { LOGOUT_CLOSE_REASON, RPC_SUPPORTED_PROTOCOL, RpcCloseCode } from "./types";
import { RpcStore, type ConnectionKind } from "../state/store";
import { Emitter } from "../util/emitter";
import { noopLogger, type Logger } from "../util/logger";
import type { Discovered } from "./discovery";

export const CORE_REQUIRED_COMMANDS: readonly RpcCommandName[] = [
  "AUTHORIZE",
  "AUTHENTICATE",
  "SUBSCRIBE",
  "UNSUBSCRIBE",
  "GET_VOICE_SETTINGS",
  "SET_VOICE_SETTINGS",
  "GET_SELECTED_VOICE_CHANNEL",
];

export interface ConnectionManagerOptions {
  clientId: string;
  createSocket?: SocketFactory;
  ports?: readonly number[];
  auth?: AuthStrategy;
  backoffMs?: readonly number[];
  pingIntervalMs?: number;
  pongTimeoutMs?: number;
  connectTimeoutMs?: number;
  firstFrameTimeoutMs?: number;
  awaitingConsentAfterMs?: number;
  launchBurstMs?: number;
  launchRetryMs?: number;
  minSessionGapMs?: number;
  stableSessionMs?: number;
  log?: Logger;
}

export interface ConnectionLost {
  code: number;
  loggedOut: boolean;
}

export class ConnectionManager {
  readonly store = new RpcStore();
  readonly connectionLost = new Emitter<ConnectionLost>();

  private readonly subscriptions: SubscriptionManager;
  private readonly createSocket: SocketFactory;
  private readonly ports: readonly number[];
  private readonly auth: AuthStrategy;
  private readonly backoff: readonly number[];
  private readonly log: Logger;
  private readonly opts: Required<
    Pick<
      ConnectionManagerOptions,
      | "pingIntervalMs"
      | "pongTimeoutMs"
      | "connectTimeoutMs"
      | "firstFrameTimeoutMs"
      | "awaitingConsentAfterMs"
      | "launchBurstMs"
      | "launchRetryMs"
      | "minSessionGapMs"
      | "stableSessionMs"
    >
  >;

  private running = false;
  private cycling = false;
  private generation = 0;
  private client: RpcClient | null = null;
  private failures = 0;
  private lastGoodPort: number | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionStartedAt = 0;
  private launchBurstUntil = 0;
  private authDenied = false;
  private promptConsent = false;
  private loggedOut = false;
  private authInFlight = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: ConnectionManagerOptions) {
    this.log = options.log ?? noopLogger;
    this.createSocket = options.createSocket ?? createWsSocket;
    this.ports = options.ports ?? defaultPorts();
    this.auth = options.auth ?? authorizeThenAuthenticate;
    this.backoff = options.backoffMs ?? [1000, 2000, 4000, 8000, 15_000];
    this.subscriptions = new SubscriptionManager(this.log);
    this.opts = {
      pingIntervalMs: options.pingIntervalMs ?? 15_000,
      pongTimeoutMs: options.pongTimeoutMs ?? 10_000,
      connectTimeoutMs: options.connectTimeoutMs ?? 1000,
      firstFrameTimeoutMs: options.firstFrameTimeoutMs ?? 2000,
      awaitingConsentAfterMs: options.awaitingConsentAfterMs ?? 300,
      launchBurstMs: options.launchBurstMs ?? 10_000,
      launchRetryMs: options.launchRetryMs ?? 1000,
      minSessionGapMs: options.minSessionGapMs ?? 250,
      stableSessionMs: options.stableSessionMs ?? 10_000,
    };
  }

  get connection(): ConnectionKind {
    return this.store.state.connection;
  }

  get isConnected(): boolean {
    return this.store.state.connection === "connected";
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.cycle();
  }

  stop(): void {
    this.running = false;
    this.generation++;
    this.cycling = false;
    this.clearReconnect();
    const client = this.client;
    if (client) this.endSession(client, RpcCloseCode.NORMAL, false);
    this.store.resetData("disconnected");
  }

  reconnectNow(): void {
    if (!this.running || this.client || this.cycling) return;
    this.clearReconnect();
    void this.cycle();
  }

  nudge(): void {
    switch (this.connection) {
      case "denied":
        void this.retryAuth();
        break;
      case "outdated":
      case "plugin-outdated":
        this.dropSession(RpcCloseCode.NORMAL);
        break;
      case "disconnected":
      case "logged-out":
        this.reconnectNow();
        break;
      default:
        break;
    }
  }

  async retryAuth(): Promise<void> {
    this.authDenied = false;
    this.promptConsent = true;
    const client = this.client;
    if (!client) {
      this.reconnectNow();
      return;
    }
    if (this.authInFlight) return;
    await this.authenticateAndSnapshot(client);
  }

  notifyApplicationLaunched(): void {
    this.launchBurstUntil = Date.now() + this.opts.launchBurstMs;
    this.reconnectNow();
  }

  notifyApplicationTerminated(): void {
    this.loggedOut = false;
    if (this.client) this.dropSession(1006);
    else this.store.resetData("disconnected");
  }

  notifySystemWake(): void {
    this.dropSession(1006);
    this.reconnectNow();
  }

  retainChannelEvents(consumer: string, events: readonly ChannelEventName[]): () => void {
    const release = this.subscriptions.retain(consumer, events);
    void this.resyncSubscriptions();
    return () => {
      release();
      void this.resyncSubscriptions();
    };
  }

  request<C extends RpcCommandName>(
    cmd: C,
    args: RpcCommandMap[C]["args"],
    options?: RequestOptions,
  ): Promise<RpcCommandMap[C]["data"]> {
    const client = this.client;
    if (!client || this.connection !== "connected") return Promise.reject(new RpcNotConnectedError(cmd));
    return client.request(cmd, args, options);
  }

  private setConnection(kind: ConnectionKind): void {
    if (this.store.state.connection !== kind) this.store.set({ connection: kind });
  }

  private nextDelay(): number {
    const index = Math.min(Math.max(this.failures - 1, 0), this.backoff.length - 1);
    let delay = this.backoff[index] ?? 15_000;
    if (Date.now() < this.launchBurstUntil) delay = Math.min(delay, this.opts.launchRetryMs);
    return delay;
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private scheduleReconnect(delayMs: number): void {
    if (!this.running) return;
    this.clearReconnect();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.cycle();
    }, delayMs);
  }

  private async cycle(): Promise<void> {
    if (!this.running || this.cycling || this.client) return;
    this.cycling = true;
    const generation = ++this.generation;
    if (this.failures === 0 && this.connection === "disconnected") this.setConnection("connecting");
    let found: Discovered | null = null;
    try {
      found = await discover({
        clientId: this.options.clientId,
        createSocket: this.createSocket,
        lastGoodPort: this.lastGoodPort,
        ports: this.ports,
        connectTimeoutMs: this.opts.connectTimeoutMs,
        firstFrameTimeoutMs: this.opts.firstFrameTimeoutMs,
        log: this.log,
      });
    } finally {
      if (generation === this.generation) this.cycling = false;
    }
    if (generation !== this.generation || !this.running) {
      found?.socket.terminate();
      return;
    }
    if (!found) {
      this.failures++;
      this.setConnection(this.loggedOut ? "logged-out" : "disconnected");
      this.scheduleReconnect(this.nextDelay());
      return;
    }
    this.loggedOut = false;
    this.lastGoodPort = found.port;
    await this.beginSession(found);
  }

  private async beginSession(found: Discovered): Promise<void> {
    const client = new RpcClient(found.socket, this.log);
    this.client = client;
    this.sessionStartedAt = Date.now();
    this.subscriptions.reset();
    client.onClosed((code, reason) => this.endSession(client, code, true, reason));
    client.onDispatch((frame) => this.onDispatch(client, frame));
    this.startPing(client);

    const { ready } = found;
    if (ready.lolka.protocol > RPC_SUPPORTED_PROTOCOL) {
      this.log.warn(`Lolka X говорит на протоколе ${ready.lolka.protocol}, плагин знает ${RPC_SUPPORTED_PROTOCOL}`);
      this.store.set({ port: found.port, version: String(ready.lolka.version ?? ""), connection: "plugin-outdated" });
      return;
    }
    this.store.set({
      connection: "connecting",
      port: found.port,
      version: ready.lolka.version,
      commands: new Set(ready.lolka.commands),
      events: new Set(ready.lolka.events),
    });
    const missing = CORE_REQUIRED_COMMANDS.filter((c) => !ready.lolka.commands.includes(c));
    if (missing.length > 0) {
      this.log.warn(`Lolka X не объявила команды: ${missing.join(", ")}`);
      this.setConnection("outdated");
      return;
    }
    if (this.authDenied) {
      this.setConnection("denied");
      return;
    }
    await this.authenticateAndSnapshot(client);
  }

  private async authenticateAndSnapshot(client: RpcClient): Promise<void> {
    this.authInFlight = true;
    try {
      this.setConnection("connecting");
      const prompt = this.promptConsent ? ("consent" as const) : undefined;
      this.promptConsent = false;
      const outcome = await this.auth({
        client,
        clientId: this.options.clientId,
        prompt,
        awaitingConsentAfterMs: this.opts.awaitingConsentAfterMs,
        onAwaitingConsent: () => {
          if (this.client === client && this.connection === "connecting") this.setConnection("awaiting-consent");
        },
      });
      if (this.client !== client) return;
      switch (outcome.kind) {
        case "denied":
          this.authDenied = true;
          this.setConnection("denied");
          return;
        case "failed":
          this.log.warn("не удалось войти в Lolka X", outcome.error.message);
          this.dropSession(1006);
          return;
        case "ok":
          this.authDenied = false;
          this.store.set({ selfUserId: outcome.user.id });
      }
      await this.subscribeAndSnapshot(client);
      if (this.client !== client) return;
      this.failures = 0;
      this.setConnection("connected");
      void this.resyncSubscriptions();
    } catch (error) {
      if (this.client === client) {
        this.log.warn("сбой при подключении к Lolka X", String(error));
        this.dropSession(1006);
      }
    } finally {
      this.authInFlight = false;
    }
  }

  private async subscribeAndSnapshot(client: RpcClient): Promise<void> {
    await this.subscriptions.sync(client, this.store.state.events, null);
    const [voiceSettings, channel] = await Promise.all([
      client.request("GET_VOICE_SETTINGS", {}),
      client.request("GET_SELECTED_VOICE_CHANNEL", {}),
    ]);
    if (this.client !== client) return;
    this.applyChannel(channel);
    this.store.set({ voiceSettings: this.store.state.voiceSettings ?? voiceSettings });
    const result = await this.subscriptions.sync(client, this.store.state.events, channel?.id ?? null);
    if (result.addedChannelEvents && this.client === client) await this.refreshChannel(client);
  }

  private dropSession(code: number): void {
    const client = this.client;
    if (!client) return;
    this.endSession(client, code, true);
  }

  private endSession(client: RpcClient, code: number, reconnect: boolean, reason = ""): void {
    if (this.client !== client) return;
    this.client = null;
    this.stopPing();
    this.generation++;
    this.cycling = false;
    const wasConnected = this.connection === "connected";
    if (!client.isClosed) client.terminate();
    if (code === RpcCloseCode.NORMAL && reason === LOGOUT_CLOSE_REASON) {
      this.loggedOut = true;
      this.authDenied = false;
      this.promptConsent = false;
    }
    this.store.resetData(this.loggedOut ? "logged-out" : "disconnected");
    this.subscriptions.reset();
    this.log.info(`соединение с Lolka X закрыто (${code})`);
    if (wasConnected) this.connectionLost.emit({ code, loggedOut: this.loggedOut && code === RpcCloseCode.NORMAL && reason === LOGOUT_CLOSE_REASON });
    if (!reconnect || !this.running) return;
    const lived = Date.now() - this.sessionStartedAt;
    if (wasConnected || lived >= this.opts.stableSessionMs) this.failures = 0;
    else this.failures++;
    this.scheduleReconnect(this.failures > 0 ? this.nextDelay() : Math.max(0, this.opts.minSessionGapMs - lived));
  }

  private startPing(client: RpcClient): void {
    this.stopPing();
    client.onPong(() => {
      if (this.pongTimer) clearTimeout(this.pongTimer);
      this.pongTimer = null;
    });
    this.pingTimer = setInterval(() => {
      if (this.client !== client) return;
      client.ping();
      if (this.pongTimer) clearTimeout(this.pongTimer);
      this.pongTimer = setTimeout(() => {
        this.log.warn("Lolka X не отвечает на ping");
        this.dropSession(1006);
      }, this.opts.pongTimeoutMs);
    }, this.opts.pingIntervalMs);
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pingTimer = null;
    this.pongTimer = null;
  }

  private applyChannel(channel: RpcChannel | null | undefined): void {
    channel ??= null;
    const voiceStates = new Map<string, VoiceStateEntry>();
    for (const entry of channel?.voice_states ?? []) voiceStates.set(entry.user.id, entry);
    const sameChannel = channel !== null && channel.id === this.store.state.channel?.id;
    this.store.set({ channel, voiceStates, speaking: sameChannel ? this.store.state.speaking : new Set() });
  }

  private enqueue(task: () => Promise<void>): void {
    this.queue = this.queue.then(task).catch((error: unknown) => {
      this.log.warn("сбой обработки события", String(error));
    });
  }

  private async refreshChannel(client: RpcClient): Promise<void> {
    const channel = await client.request("GET_SELECTED_VOICE_CHANNEL", {});
    if (this.client !== client) return;
    this.applyChannel(channel);
  }

  private async resyncSubscriptions(): Promise<void> {
    const client = this.client;
    if (!client || this.connection !== "connected") return;
    this.enqueue(async () => {
      if (this.client !== client) return;
      const result = await this.subscriptions.sync(client, this.store.state.events, this.store.state.channel?.id ?? null);
      if (result.addedChannelEvents && this.client === client) await this.refreshChannel(client);
    });
  }

  private onDispatch(client: RpcClient, frame: RpcDispatchFrame): void {
    if (this.client !== client) return;
    const state = this.store.state;
    switch (frame.evt) {
      case "VOICE_SETTINGS_UPDATE":
        this.store.set({ voiceSettings: frame.data as VoiceSettings });
        break;
      case "VOICE_CHANNEL_SELECT":
        this.enqueue(async () => {
          if (this.client !== client) return;
          await this.refreshChannel(client);
          const result = await this.subscriptions.sync(
            client,
            this.store.state.events,
            this.store.state.channel?.id ?? null,
          );
          if (result.addedChannelEvents && this.client === client) await this.refreshChannel(client);
        });
        break;
      case "VOICE_CONNECTION_STATUS":
        this.store.set({ voiceConnection: frame.data as VoiceConnectionStatusData });
        break;
      case "VIDEO_STATE_UPDATE":
        this.store.set({ video: (frame.data as ActiveStateData).active });
        break;
      case "SCREENSHARE_STATE_UPDATE":
        this.store.set({ screenshare: (frame.data as ActiveStateData).active });
        break;
      case "lolka.USER_STATUS_UPDATE":
        this.store.set({ status: (frame.data as { status: UserStatus }).status });
        break;
      case "SPEAKING_START":
      case "SPEAKING_STOP": {
        const data = frame.data as SpeakingData;
        if (data.channel_id !== state.channel?.id) break;
        const speaking = new Set(state.speaking);
        if (frame.evt === "SPEAKING_START") speaking.add(data.user_id);
        else speaking.delete(data.user_id);
        this.store.set({ speaking });
        break;
      }
      case "VOICE_STATE_CREATE":
      case "VOICE_STATE_UPDATE": {
        const entry = frame.data as VoiceStateEntry;
        const voiceStates = new Map(state.voiceStates);
        voiceStates.set(entry.user.id, entry);
        this.store.set({ voiceStates });
        break;
      }
      case "VOICE_STATE_DELETE": {
        const entry = frame.data as VoiceStateEntry;
        const voiceStates = new Map(state.voiceStates);
        voiceStates.delete(entry.user.id);
        const speaking = new Set(state.speaking);
        speaking.delete(entry.user.id);
        this.store.set({ voiceStates, speaking });
        break;
      }
      default:
        break;
    }
  }
}
