import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server as HttpServer } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import {
  CLIENT_ID_STREAMDECK,
  CLIENT_ID_STREAMDOCK,
  ChannelType,
  LOGOUT_CLOSE_REASON,
  RESERVED_CLIENT_IDS,
  RPC_CHANNEL_EVENTS,
  RPC_COMMANDS,
  RPC_EVENTS,
  RPC_EVENTS_WITH_INITIAL_STATE,
  RPC_PROTOCOL_VERSION,
  RpcCloseCode,
  RpcErrorCode,
  USER_STATUSES,
  USER_STATUS_DURATIONS,
} from "@lolka-streamdeck/core";
import type {
  AudioIoSettings,
  LolkaVoiceMode,
  ReadyData,
  RpcChannel,
  RpcChannelListItem,
  UserStatus,
  VoiceConnectionState,
  VoiceConnectionStatusData,
  VoiceSettings,
  VoiceStateEntry,
} from "@lolka-streamdeck/core";
import { defaultWorld, type MockChannel, type MockMember, type WorldData } from "./world";

export type MockMode = "lolka" | "foreign" | "close-4000";

export type ConsentMode = "allow" | "deny" | "delay" | "remember";

const APP_NAMES: Record<string, string> = { [CLIENT_ID_STREAMDECK]: "Stream Deck", [CLIENT_ID_STREAMDOCK]: "Stream Dock" };

export interface MockRpcOptions {
  port?: number;
  host?: string;
  mode?: MockMode;
  consent?: ConsentMode;
  consentDelayMs?: number;
  commands?: readonly string[];
  events?: readonly string[];
  loggedOut?: boolean;
  codeTtlMs?: number;
  protocol?: number;
  connectDelayMs?: number;
  world?: WorldData;
  version?: string;
}

export type FaultKind = "drop" | "delay" | "error";

export interface Fault {
  cmd?: string;
  kind: FaultKind;
  times?: number;
  delayMs?: number;
  code?: number;
}

export interface ReceivedFrame {
  connectionId: number;
  clientId: string;
  frame: { cmd?: string; args?: unknown; evt?: string; nonce?: string };
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const RESERVED: readonly string[] = RESERVED_CLIENT_IDS;

const UNIMPLEMENTED_COMMANDS: readonly string[] = [
  "SET_ACTIVITY",
  "SEND_ACTIVITY_JOIN_INVITE",
  "CLOSE_ACTIVITY_JOIN_REQUEST",
  "CLOSE_ACTIVITY_REQUEST",
  "ACTIVITY_INVITE_USER",
  "ACCEPT_ACTIVITY_INVITE",
  "GET_GUILD",
  "GET_USER",
  "GET_RELATIONSHIPS",
  "SET_VOICE_SETTINGS_2",
  "GET_CLIENT_VOICE_SETTINGS",
  "SET_USER_VOICE_SETTINGS_2",
  "SET_CERTIFIED_DEVICES",
  "CAPTURE_SHORTCUT",
  "GET_SKUS",
  "GET_ENTITLEMENTS",
  "GET_NETWORKING_CONFIG",
  "NETWORKING_SYSTEM_METRICS",
  "NETWORKING_PEER_METRICS",
  "NETWORKING_CREATE_TOKEN",
  "OPEN_OVERLAY_VOICE_SETTINGS",
  "OPEN_OVERLAY_GUILD_INVITE",
  "OPEN_OVERLAY_ACTIVITY_INVITE",
  "SET_OVERLAY_LOCKED",
  "INVITE_BROWSER",
  "DEEP_LINK",
  "BROWSER",
  "CREATE_CHANNEL_INVITE",
  "GET_APPLICATION_TICKET",
  "VALIDATE_APPLICATION",
  "START_PURCHASE",
  "SET_CHANNEL_PERMISSIONS",
  "GET_CHANNEL_PERMISSIONS",
];

const UNIMPLEMENTED_EVENTS: readonly string[] = [
  "GUILD_STATUS",
  "GUILD_CREATE",
  "CHANNEL_CREATE",
  "MESSAGE_CREATE",
  "MESSAGE_UPDATE",
  "MESSAGE_DELETE",
  "NOTIFICATION_CREATE",
  "RELATIONSHIP_UPDATE",
  "VOICE_SETTINGS_UPDATE_2",
  "ACTIVITY_JOIN",
  "ACTIVITY_SPECTATE",
  "ACTIVITY_JOIN_REQUEST",
  "ACTIVITY_INVITE",
  "GAME_JOIN",
  "GAME_SPECTATE",
  "ENTITLEMENT_CREATE",
  "ENTITLEMENT_DELETE",
  "CURRENT_USER_UPDATE",
  "OVERLAY_UPDATE",
];

const MAX_MESSAGE_BYTES = 3_145_728;

const ALLOWED_ARGS: Record<string, readonly string[]> = {
  AUTHORIZE: ["client_id", "prompt", "scopes", "scope", "rpc_token", "username", "code_challenge", "code_challenge_method", "response_type"],
  AUTHENTICATE: ["access_token"],
  SUBSCRIBE: ["channel_id"],
  UNSUBSCRIBE: ["channel_id"],
  GET_GUILDS: [],
  GET_CHANNELS: ["guild_id"],
  GET_CHANNEL: ["channel_id"],
  GET_SELECTED_VOICE_CHANNEL: [],
  SELECT_VOICE_CHANNEL: ["channel_id", "timeout", "force", "navigate"],
  SELECT_TEXT_CHANNEL: ["channel_id"],
  GET_VOICE_SETTINGS: [],
  SET_VOICE_SETTINGS: [
    "input", "output", "mode", "mute", "deaf", "automatic_gain_control", "echo_cancellation", "noise_suppression",
    "qos", "silence_warning", "lolka",
  ],
  SET_USER_VOICE_SETTINGS: ["user_id", "volume", "mute", "pan"],
  TOGGLE_VIDEO: [],
  TOGGLE_SCREENSHARE: ["pid"],
  PUSH_TO_TALK: ["active"],
  GET_SOUNDBOARD_SOUNDS: [],
  PLAY_SOUNDBOARD_SOUND: ["guild_id", "sound_id"],
  "lolka.SET_USER_STATUS": ["status", "duration_minutes"],
  "lolka.PUSH_TO_MUTE": ["active"],
  "lolka.OPEN_SCREENSHARE_PICKER": [],
};

interface Connection {
  id: number;
  ws: WebSocket;
  clientId: string;
  authenticated: boolean;
  authorizing: boolean;
  codes: Map<string, number>;
  subscriptions: Set<string>;
  lastSent: Map<string, string>;
  pttHeld: boolean;
  pushToMuteHeld: boolean;
}

export interface ConnectionInfo {
  id: number;
  clientId: string;
  authenticated: boolean;
  subscriptions: string[];
}

interface ActiveFault extends Fault {
  remaining: number;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function subscriptionKey(evt: string, channelId?: string): string {
  return channelId === undefined ? evt : `${evt}:${channelId}`;
}

export class MockRpcServer {
  readonly received: ReceivedFrame[] = [];
  readonly consentDialogs = new Map<string, number>();

  readonly http: HttpServer;
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  private readonly connections = new Set<Connection>();
  private readonly faults: ActiveFault[] = [];
  private readonly remembered = new Map<string, boolean>();
  private readonly pending = new Map<
    string,
    { promise: Promise<boolean>; resolve: (allow: boolean) => void; waiters: Set<Connection> }
  >();
  private nextConnectionId = 1;

  private mode: MockMode;
  private consent: ConsentMode;
  private consentDelayMs: number;
  private loggedOut: boolean;
  private commands: string[];
  private events: string[];
  private readonly codeTtlMs: number;
  private readonly protocol: number;
  private readonly connectDelayMs: number;
  private readonly version: string;
  private readonly world: WorldData;

  private audioMuted = false;
  private deaf = false;
  private inputVolume = 100;
  private outputVolume = 100;
  private inputDeviceId = "default";
  private outputDeviceId = "default";
  private voiceMode: LolkaVoiceMode = "voice_activation";
  private noiseSuppression = true;
  private echoCancellation = false;
  private autoGainControl = false;
  private autoThreshold = false;
  private threshold = -50;
  private pttDelay = 200;
  private currentChannelId: string | null = null;
  private members = new Map<string, Map<string, MockMember>>();
  private userVolumes = new Map<string, number>();
  private videoActive = false;
  private screenshareActive = false;
  private status: UserStatus = "online";
  private connectionState: VoiceConnectionState = "DISCONNECTED";
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  lastTextChannelId: string | null = null;
  lastNavigate = false;
  screensharePickerOpened = 0;
  lastSoundPlayed: { sound_id: string; guild_id: string } | null = null;
  lastStatusDuration: number | null = null;
  noVideoRight = false;

  private port = 0;

  constructor(private readonly options: MockRpcOptions = {}) {
    this.mode = options.mode ?? "lolka";
    this.consent = options.consent ?? "allow";
    this.consentDelayMs = options.consentDelayMs ?? 200;
    this.loggedOut = options.loggedOut ?? false;
    this.commands = [...(options.commands ?? RPC_COMMANDS)];
    this.events = [...(options.events ?? RPC_EVENTS)];
    this.codeTtlMs = options.codeTtlMs ?? 60_000;
    this.protocol = options.protocol ?? 1;
    this.connectDelayMs = options.connectDelayMs ?? 20;
    this.version = options.version ?? "2.0.70";
    this.world = options.world ?? defaultWorld();
    for (const [channelId, list] of Object.entries(this.world.members)) {
      this.members.set(channelId, new Map(list.map((m) => [m.user.id, { ...m }])));
    }
    this.http = createServer((_req, res) => {
      res.statusCode = 426;
      res.end();
    });
    this.http.on("upgrade", (req, socket, head) => this.onUpgrade(req, socket, head));
  }

  async listen(): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this.http.once("error", reject);
      this.http.listen(this.options.port ?? 0, this.options.host ?? "127.0.0.1", () => {
        this.http.off("error", reject);
        resolve();
      });
    });
    const address = this.http.address();
    this.port = typeof address === "object" && address ? address.port : 0;
    return this.port;
  }

  get listenPort(): number {
    return this.port;
  }

  get url(): string {
    return `ws://127.0.0.1:${this.port}`;
  }

  async close(): Promise<void> {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    for (const conn of this.connections) conn.ws.terminate();
    this.connections.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    this.http.closeAllConnections();
    await new Promise<void>((resolve) => this.http.close(() => resolve()));
  }

  setMode(mode: MockMode): void {
    this.mode = mode;
  }

  setConsentMode(mode: ConsentMode, delayMs?: number): void {
    this.consent = mode;
    if (delayMs !== undefined) this.consentDelayMs = delayMs;
  }

  pendingConsents(): string[] {
    return [...this.pending.keys()];
  }

  answerConsent(clientId: string, allow: boolean): void {
    this.remembered.set(clientId, allow);
    this.pending.get(clientId)?.resolve(allow);
  }

  closeConsentWindow(clientId: string): void {
    this.pending.get(clientId)?.resolve(false);
  }

  rememberedConsent(clientId: string): boolean | undefined {
    return this.remembered.get(clientId);
  }

  forgetConsent(clientId: string): void {
    this.remembered.delete(clientId);
    for (const conn of [...this.connections]) {
      if (conn.clientId === clientId && conn.authenticated) conn.ws.close(RpcCloseCode.CONSENT_REVOKED, "Token revoked");
    }
  }

  revokeConsent(clientId: string): void {
    this.remembered.set(clientId, false);
    for (const conn of [...this.connections]) {
      if (conn.clientId === clientId) conn.ws.close(RpcCloseCode.CONSENT_REVOKED, "Token revoked");
    }
  }

  setLoggedOut(value: boolean): void {
    this.loggedOut = value;
    if (value) this.disconnectAll(RpcCloseCode.NORMAL, LOGOUT_CLOSE_REASON);
  }

  setSupported(commands: readonly string[], events: readonly string[]): void {
    this.commands = [...commands];
    this.events = [...events];
  }

  addFault(fault: Fault): void {
    this.faults.push({ ...fault, remaining: fault.times ?? 1 });
  }

  clearFaults(): void {
    this.faults.length = 0;
  }

  disconnectAll(code: number = RpcCloseCode.NORMAL, reason = "closed by mock"): void {
    for (const conn of [...this.connections]) conn.ws.close(code, reason);
  }

  killAll(): void {
    for (const conn of [...this.connections]) conn.ws.terminate();
  }

  listConnections(): ConnectionInfo[] {
    return [...this.connections].map((c) => ({
      id: c.id,
      clientId: c.clientId,
      authenticated: c.authenticated,
      subscriptions: [...c.subscriptions],
    }));
  }

  framesFor(cmd: string): ReceivedFrame[] {
    return this.received.filter((r) => r.frame.cmd === cmd);
  }

  get voiceSettings(): VoiceSettings {
    return this.buildVoiceSettings();
  }

  get inVoiceChannelId(): string | null {
    return this.currentChannelId;
  }

  get isPttHeld(): boolean {
    return [...this.connections].some((c) => c.pttHeld);
  }

  get isPushToMuteHeld(): boolean {
    return [...this.connections].some((c) => c.pushToMuteHeld);
  }

  get video(): boolean {
    return this.videoActive;
  }

  get screenshare(): boolean {
    return this.screenshareActive;
  }

  get userStatus(): UserStatus {
    return this.status;
  }

  get userVolume(): ReadonlyMap<string, number> {
    return this.userVolumes;
  }

  changeVoiceSettingsFromApp(patch: {
    mute?: boolean;
    deaf?: boolean;
    inputVolume?: number;
    outputVolume?: number;
    voiceMode?: LolkaVoiceMode;
  }): void {
    if (patch.deaf !== undefined) this.deaf = patch.deaf;
    if (patch.mute !== undefined) this.audioMuted = patch.mute;
    if (patch.inputVolume !== undefined) this.inputVolume = patch.inputVolume;
    if (patch.outputVolume !== undefined) this.outputVolume = patch.outputVolume;
    if (patch.voiceMode !== undefined) this.voiceMode = patch.voiceMode;
    this.emit("VOICE_SETTINGS_UPDATE", this.buildVoiceSettings());
  }

  setSpeaking(channelId: string, userId: string, active: boolean): void {
    this.emit(active ? "SPEAKING_START" : "SPEAKING_STOP", { user_id: userId, channel_id: channelId }, channelId);
  }

  joinFromApp(channelId: string): void {
    this.joinChannel(channelId);
  }

  leaveFromApp(): void {
    this.leaveChannel();
  }

  setVideoFromApp(active: boolean): void {
    this.videoActive = active;
    this.emit("VIDEO_STATE_UPDATE", { active });
  }

  setScreenshareFromApp(active: boolean): void {
    this.screenshareActive = active;
    this.emit("SCREENSHARE_STATE_UPDATE", { active, pid: null, application: null });
  }

  setStatusFromApp(status: UserStatus): void {
    this.status = status;
    this.emit("lolka.USER_STATUS_UPDATE", { status });
  }

  setConnectionState(state: VoiceConnectionState): void {
    this.connectionState = state;
    this.emit("VOICE_CONNECTION_STATUS", this.buildConnectionStatus());
  }

  memberJoin(channelId: string, userId: string): void {
    const user = this.world.users.find((u) => u.id === userId);
    if (!user) throw new Error(`нет пользователя ${userId}`);
    const map = this.membersOf(channelId);
    const m: MockMember = { user, nick: user.global_name ?? user.username, selfMute: false, selfDeaf: false };
    map.set(userId, m);
    this.emit("VOICE_STATE_CREATE", this.voiceStateEntry(m), channelId);
  }

  memberLeave(channelId: string, userId: string): void {
    const map = this.membersOf(channelId);
    const m = map.get(userId);
    if (!m) return;
    map.delete(userId);
    this.emit("VOICE_STATE_DELETE", this.voiceStateEntry(m), channelId);
  }

  private onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    if (this.loggedOut) {
      socket.destroy();
      return;
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${this.port}` && host !== `localhost:${this.port}`) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    if (url.pathname !== "/") {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, req, url));
  }

  private onConnection(ws: WebSocket, req: IncomingMessage, url: URL): void {
    const clientId = url.searchParams.get("client_id") ?? "";
    if (url.searchParams.get("v") !== String(RPC_PROTOCOL_VERSION)) {
      ws.close(RpcCloseCode.BAD_VERSION, "Invalid Version");
      return;
    }
    const encoding = url.searchParams.get("encoding") ?? "json";
    if (encoding !== "json") {
      ws.close(RpcCloseCode.BAD_ENCODING, "Invalid Encoding");
      return;
    }
    if (this.mode === "close-4000") {
      ws.close(RpcCloseCode.BAD_CLIENT_ID, "Unknown application");
      return;
    }
    if (this.mode === "lolka") {
      if (!clientId) {
        ws.close(RpcCloseCode.BAD_CLIENT_ID, "No Client ID Specified");
        return;
      }
      const inReservedRange = /^10[0-9]{2}$/.test(clientId);
      if (!/^[0-9]{1,20}$/.test(clientId) || (inReservedRange && !RESERVED.includes(clientId))) {
        ws.close(RpcCloseCode.BAD_CLIENT_ID, "Invalid Client ID");
        return;
      }
      const origin = req.headers.origin;
      if (!RESERVED.includes(clientId) || typeof origin === "string") {
        ws.close(RpcCloseCode.BAD_ORIGIN, "Invalid Origin");
        return;
      }
    }
    const conn: Connection = {
      id: this.nextConnectionId++,
      ws,
      clientId,
      authenticated: false,
      authorizing: false,
      codes: new Map(),
      subscriptions: new Set(),
      lastSent: new Map(),
      pttHeld: false,
      pushToMuteHeld: false,
    };
    this.connections.add(conn);
    ws.on("message", (raw, isBinary) => {
      if (isBinary) ws.close(RpcCloseCode.UNSUPPORTED, "Unsupported data");
      else void this.onMessage(conn, raw);
    });
    ws.on("close", () => this.onClose(conn));
    ws.on("error", () => undefined);
    this.send(conn, { cmd: "DISPATCH", evt: "READY", data: this.buildReady(), nonce: null });
  }

  private onClose(conn: Connection): void {
    this.connections.delete(conn);
    for (const entry of [...this.pending.values()]) {
      entry.waiters.delete(conn);
      if (entry.waiters.size === 0) entry.resolve(false);
    }
    conn.pttHeld = false;
    conn.pushToMuteHeld = false;
  }

  private buildReady(): ReadyData {
    const base = {
      v: RPC_PROTOCOL_VERSION,
      config: { cdn_host: "cdn.lolka.invalid", api_endpoint: "//lolka.invalid/api", environment: "test" },
    };
    if (this.mode !== "lolka") return base as unknown as ReadyData;
    return {
      ...base,
      lolka: {
        app: "Lolka X",
        version: this.version,
        protocol: this.protocol,
        commands: [...this.commands],
        events: [...this.events],
      },
    };
  }

  private send(conn: Connection, frame: unknown): void {
    if (conn.ws.readyState === WebSocket.OPEN) conn.ws.send(JSON.stringify(frame));
  }

  private sendError(conn: Connection, cmd: string, nonce: string | null, code: number, message: string): void {
    this.send(conn, { cmd, evt: "ERROR", data: { code, message }, nonce });
  }

  private takeFault(cmd: string): ActiveFault | null {
    for (const fault of this.faults) {
      if (fault.remaining <= 0) continue;
      if (fault.cmd !== undefined && fault.cmd !== cmd) continue;
      fault.remaining -= 1;
      return fault;
    }
    return null;
  }

  private async onMessage(conn: Connection, raw: RawData): Promise<void> {
    let frame: unknown;
    try {
      frame = JSON.parse(raw.toString());
    } catch {
      conn.ws.close(RpcCloseCode.UNSUPPORTED, "Unsupported data");
      return;
    }
    if (!isObject(frame) || typeof frame.cmd !== "string") {
      this.sendError(conn, "", null, RpcErrorCode.BAD_ARGS, "invalid frame");
      return;
    }
    const cmd = frame.cmd;
    const nonce = typeof frame.nonce === "string" && frame.nonce !== "" ? frame.nonce : null;
    const args: unknown = frame.args ?? {};
    const evt = typeof frame.evt === "string" ? frame.evt : undefined;
    this.received.push({
      connectionId: conn.id,
      clientId: conn.clientId,
      frame: { cmd, args: frame.args, evt, nonce: nonce ?? undefined },
    });

    try {
      if (this.mode === "foreign") {
        if (cmd === "AUTHORIZE") this.send(conn, { cmd, data: { code: "fake" }, evt: null, nonce });
        else this.sendError(conn, cmd, nonce, RpcErrorCode.UNSUPPORTED_COMMAND, "not lolka");
        return;
      }
      if (nonce === null) throw new RpcError(RpcErrorCode.BAD_ARGS, "Payload requires a nonce");
      const known = (RPC_COMMANDS as readonly string[]).includes(cmd);
      if (!known && !UNIMPLEMENTED_COMMANDS.includes(cmd)) {
        throw new RpcError(RpcErrorCode.UNSUPPORTED_COMMAND, `Invalid command: ${cmd}`);
      }
      if (!conn.authenticated && cmd !== "AUTHORIZE" && cmd !== "AUTHENTICATE") {
        throw new RpcError(RpcErrorCode.FORBIDDEN, "Not authenticated or invalid scope");
      }
      if (!known || !this.commands.includes(cmd)) {
        throw new RpcError(RpcErrorCode.FORBIDDEN, "Not authenticated or invalid scope");
      }
      const fault = this.takeFault(cmd);
      if (fault?.kind === "drop") return;
      if (fault?.kind === "delay") await new Promise((r) => setTimeout(r, fault.delayMs ?? 100));
      if (fault?.kind === "error") {
        throw new RpcError(fault.code ?? RpcErrorCode.UNKNOWN, "injected fault");
      }
      this.checkArgs(cmd, args);
      const afterSend: Array<() => void> = [];
      const data = await this.handleCommand(conn, cmd, args, evt, afterSend);
      this.send(conn, { cmd, data, evt: null, nonce });
      for (const fn of afterSend) fn();
    } catch (error) {
      if (error instanceof RpcError) this.sendError(conn, cmd, nonce, error.code, error.message);
      else this.sendError(conn, cmd, nonce, RpcErrorCode.UNKNOWN, String(error));
    }
  }

  private checkArgs(cmd: string, args: unknown): void {
    if (!isObject(args)) throw new RpcError(RpcErrorCode.BAD_ARGS, "args must be an object");
    const allowed = ALLOWED_ARGS[cmd];
    if (!allowed) return;
    const extra = Object.keys(args).filter((k) => !allowed.includes(k));
    if (extra.length > 0) throw new RpcError(RpcErrorCode.BAD_ARGS, `"${extra[0]}" is not allowed`);
  }

  private async handleCommand(
    conn: Connection,
    cmd: string,
    args: unknown,
    evt: string | undefined,
    afterSend: Array<() => void>,
  ): Promise<unknown> {
    const a = isObject(args) ? args : {};
    switch (cmd) {
      case "AUTHORIZE":
        return this.cmdAuthorize(conn, a);
      case "AUTHENTICATE":
        return this.cmdAuthenticate(conn, a);
      case "SUBSCRIBE":
      case "UNSUBSCRIBE":
        return this.cmdSubscribe(conn, cmd === "SUBSCRIBE", evt, a, afterSend);
      case "GET_GUILDS":
        return { guilds: this.world.guilds.map((g) => ({ ...g })) };
      case "GET_CHANNELS":
        return this.cmdGetChannels(a);
      case "GET_CHANNEL":
        return this.channelObject(this.requireChannel(a.channel_id));
      case "GET_SELECTED_VOICE_CHANNEL":
        return this.currentChannelId ? this.channelObject(this.requireChannel(this.currentChannelId)) : null;
      case "SELECT_VOICE_CHANNEL":
        return this.cmdSelectVoice(a);
      case "SELECT_TEXT_CHANNEL":
        return this.cmdSelectText(a);
      case "GET_VOICE_SETTINGS":
        return this.buildVoiceSettings();
      case "SET_VOICE_SETTINGS":
        return this.cmdSetVoiceSettings(a, afterSend);
      case "SET_USER_VOICE_SETTINGS":
        return this.cmdSetUserVoice(a);
      case "TOGGLE_VIDEO":
        this.requireVoiceAndVideoRight();
        this.videoActive = !this.videoActive;
        afterSend.push(() => this.emit("VIDEO_STATE_UPDATE", { active: this.videoActive }));
        return null;
      case "TOGGLE_SCREENSHARE":
        this.requireVoiceAndVideoRight();
        this.screenshareActive = !this.screenshareActive;
        afterSend.push(() =>
          this.emit("SCREENSHARE_STATE_UPDATE", { active: this.screenshareActive, pid: null, application: null }),
        );
        return null;
      case "lolka.OPEN_SCREENSHARE_PICKER":
        this.requireVoiceAndVideoRight();
        this.screensharePickerOpened += 1;
        return null;
      case "PUSH_TO_TALK":
        if (typeof a.active !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "active");
        if (this.voiceMode === "ptt") conn.pttHeld = a.active;
        return null;
      case "lolka.PUSH_TO_MUTE":
        if (typeof a.active !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "active");
        if (this.voiceMode !== "ptt") conn.pushToMuteHeld = a.active;
        return null;
      case "GET_SOUNDBOARD_SOUNDS":
        return this.world.sounds.map((s) => ({ ...s }));
      case "PLAY_SOUNDBOARD_SOUND":
        return this.cmdPlaySound(a);
      case "lolka.SET_USER_STATUS":
        return this.cmdSetStatus(a, afterSend);
      default:
        throw new RpcError(RpcErrorCode.UNSUPPORTED_COMMAND, "unsupported command");
    }
  }

  private async cmdAuthorize(conn: Connection, a: Record<string, unknown>): Promise<unknown> {
    if (typeof a.client_id !== "string" || a.client_id === "") {
      throw new RpcError(RpcErrorCode.BAD_CLIENT_ID, "No client id provided");
    }
    if (conn.authenticated) throw new RpcError(RpcErrorCode.UNSUPPORTED_COMMAND, "Already authenticated");
    if (conn.authorizing) throw new RpcError(RpcErrorCode.UNSUPPORTED_COMMAND, "Already authing");
    if (a.response_type === "token") throw new RpcError(RpcErrorCode.UNSUPPORTED_COMMAND, "Invalid response_type");
    if (a.client_id !== conn.clientId) {
      throw new RpcError(RpcErrorCode.BAD_CLIENT_ID, "Application does not match the connection's");
    }
    if (a.prompt !== undefined && a.prompt !== "consent") throw new RpcError(RpcErrorCode.BAD_ARGS, "prompt");
    if (!RESERVED.includes(conn.clientId)) {
      throw new RpcError(RpcErrorCode.CONSENT_DENIED, "OAuth2 Error: invalid_client: Unknown application");
    }
    conn.authorizing = true;
    let allow: boolean;
    try {
      allow = await this.decideConsent(conn, a.prompt === "consent");
    } finally {
      conn.authorizing = false;
    }
    if (!allow) {
      throw new RpcError(
        RpcErrorCode.CONSENT_DENIED,
        "OAuth2 Error: access_denied: The resource owner or authorization server denied the request",
      );
    }
    const code = randomBytes(32).toString("base64url");
    conn.codes.set(code, Date.now() + this.codeTtlMs);
    return { code };
  }

  private decideConsent(conn: Connection, reprompt: boolean): Promise<boolean> {
    const clientId = conn.clientId;
    const known = this.remembered.get(clientId);
    if (known !== undefined && !(reprompt && known === false)) return Promise.resolve(known);
    if (this.consent === "allow") return Promise.resolve(true);
    if (this.consent === "deny") return Promise.resolve(false);
    const existing = this.pending.get(clientId);
    if (existing) {
      existing.waiters.add(conn);
      return existing.promise;
    }
    this.consentDialogs.set(clientId, (this.consentDialogs.get(clientId) ?? 0) + 1);
    let resolve!: (allow: boolean) => void;
    const promise = new Promise<boolean>((r) => {
      resolve = r;
    });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (allow: boolean): void => {
      if (timer) clearTimeout(timer);
      if (this.pending.get(clientId) === entry) this.pending.delete(clientId);
      resolve(allow);
    };
    const entry = { promise, resolve: finish, waiters: new Set([conn]) };
    this.pending.set(clientId, entry);
    if (this.consent === "delay") timer = setTimeout(() => finish(true), this.consentDelayMs);
    return promise;
  }

  private cmdAuthenticate(conn: Connection, a: Record<string, unknown>): unknown {
    if (conn.authenticated) throw new RpcError(RpcErrorCode.UNSUPPORTED_COMMAND, "Already authenticated");
    const token = a.access_token;
    const expiresAt = typeof token === "string" ? conn.codes.get(token) : undefined;
    if (typeof token !== "string" || expiresAt === undefined) throw new RpcError(RpcErrorCode.BAD_TOKEN, "Invalid token");
    conn.codes.delete(token);
    if (expiresAt < Date.now()) throw new RpcError(RpcErrorCode.BAD_TOKEN, "Invalid token");
    conn.authenticated = true;
    return {
      access_token: token,
      user: {
        ...this.world.self,
        avatar: "https://cdn.lolka.invalid/avatars/100/a.webp",
        avatar_decoration_data: null,
        flags: 0,
        public_flags: 0,
        premium_type: 0,
      },
      scopes: [],
      expires: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
      application: { id: conn.clientId, name: APP_NAMES[conn.clientId] ?? "", icon: null, description: "", rpc_origins: [] },
    };
  }

  private cmdSubscribe(
    conn: Connection,
    subscribe: boolean,
    evt: string | undefined,
    a: Record<string, unknown>,
    afterSend: Array<() => void>,
  ): unknown {
    if (evt !== undefined && UNIMPLEMENTED_EVENTS.includes(evt)) {
      throw new RpcError(RpcErrorCode.FORBIDDEN, "Not authenticated or invalid scope");
    }
    if (evt === undefined || !(RPC_EVENTS as readonly string[]).includes(evt)) {
      throw new RpcError(RpcErrorCode.BAD_EVENT, `Invalid event: ${evt ?? ""}`);
    }
    if (!this.events.includes(evt)) throw new RpcError(RpcErrorCode.FORBIDDEN, "Not authenticated or invalid scope");
    let key = evt;
    if ((RPC_CHANNEL_EVENTS as readonly string[]).includes(evt)) {
      if (typeof a.channel_id !== "string" || a.channel_id === "") {
        throw new RpcError(RpcErrorCode.BAD_ARGS, "Invalid subscription parameters provided");
      }
      if (!this.world.channels.some((c) => c.id === a.channel_id)) {
        throw new RpcError(RpcErrorCode.BAD_CHANNEL, "bad channel");
      }
      key = subscriptionKey(evt, a.channel_id);
    } else if (a.channel_id !== undefined) {
      throw new RpcError(RpcErrorCode.BAD_ARGS, "Invalid subscription parameters provided");
    }
    if (!subscribe) {
      conn.subscriptions.delete(key);
      conn.lastSent.delete(key);
      return { evt };
    }
    conn.subscriptions.add(key);
    if ((RPC_EVENTS_WITH_INITIAL_STATE as readonly string[]).includes(evt)) {
      afterSend.push(() => this.sendEvent(conn, key, evt, this.initialState(evt)));
    }
    return { evt };
  }

  private initialState(evt: string): unknown {
    switch (evt) {
      case "VOICE_SETTINGS_UPDATE":
        return this.buildVoiceSettings();
      case "VIDEO_STATE_UPDATE":
        return { active: this.videoActive };
      case "SCREENSHARE_STATE_UPDATE":
        return { active: this.screenshareActive, pid: null, application: null };
      case "VOICE_CONNECTION_STATUS":
        return this.buildConnectionStatus();
      default:
        return { status: this.status };
    }
  }

  private sendEvent(conn: Connection, key: string, evt: string, data: unknown): void {
    if ((RPC_EVENTS_WITH_INITIAL_STATE as readonly string[]).includes(evt)) {
      const serialized = JSON.stringify(data);
      if (conn.lastSent.get(key) === serialized) return;
      conn.lastSent.set(key, serialized);
    }
    this.send(conn, { cmd: "DISPATCH", evt, data, nonce: null });
  }

  private emit(evt: string, data: unknown, channelId?: string): void {
    const key = subscriptionKey(evt, channelId);
    for (const conn of this.connections) {
      if (conn.authenticated && conn.subscriptions.has(key)) this.sendEvent(conn, key, evt, data);
    }
  }

  private cmdGetChannels(a: Record<string, unknown>): { channels: RpcChannelListItem[] } {
    if (typeof a.guild_id !== "string" || !this.world.guilds.some((g) => g.id === a.guild_id)) {
      throw new RpcError(RpcErrorCode.BAD_GUILD, "bad guild");
    }
    return {
      channels: this.world.channels
        .filter((c) => c.guild_id === a.guild_id)
        .map((c) => ({ id: c.id, name: c.name, type: c.type, parent_id: c.parent_id, position: c.position })),
    };
  }

  private requireChannel(id: unknown): MockChannel {
    const found = typeof id === "string" ? this.world.channels.find((c) => c.id === id) : undefined;
    if (!found) throw new RpcError(RpcErrorCode.BAD_CHANNEL, "bad channel");
    return found;
  }

  private membersOf(channelId: string): Map<string, MockMember> {
    let map = this.members.get(channelId);
    if (!map) {
      map = new Map();
      this.members.set(channelId, map);
    }
    return map;
  }

  private voiceStateEntry(m: MockMember): VoiceStateEntry {
    const isSelf = m.user.id === this.world.self.id;
    const selfMute = isSelf ? this.audioMuted || this.deaf : m.selfMute;
    const selfDeaf = isSelf ? this.deaf : m.selfDeaf;
    return {
      nick: m.nick,
      mute: false,
      volume: this.userVolumes.get(m.user.id) ?? 100,
      pan: { left: 1, right: 1 },
      voice_state: { mute: false, deaf: false, self_mute: selfMute, self_deaf: selfDeaf, suppress: false },
      user: m.user,
    };
  }

  private channelObject(c: MockChannel): RpcChannel {
    const base: RpcChannel = {
      id: c.id,
      guild_id: c.guild_id,
      name: c.name,
      type: c.type,
      topic: "",
      position: c.position,
      messages: [],
    };
    base.voice_states = [];
    if (c.type === ChannelType.VOICE || c.type === ChannelType.STAGE) {
      base.bitrate = 64000;
      base.user_limit = 0;
      base.voice_states = [...this.membersOf(c.id).values()].map((m) => this.voiceStateEntry(m));
    }
    return base;
  }

  private cmdSelectVoice(a: Record<string, unknown>): RpcChannel | null {
    if (a.timeout !== undefined && (typeof a.timeout !== "number" || a.timeout < 1 || a.timeout > 60)) {
      throw new RpcError(RpcErrorCode.BAD_ARGS, "timeout");
    }
    if (a.force !== undefined && typeof a.force !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "force");
    if (a.navigate !== undefined && typeof a.navigate !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "navigate");
    if (a.channel_id === undefined) throw new RpcError(RpcErrorCode.BAD_ARGS, "channel_id");
    if (a.channel_id === null) {
      this.lastNavigate = false;
      this.leaveChannel();
      return null;
    }
    const channel = this.requireChannel(a.channel_id);
    if (channel.type !== ChannelType.VOICE && channel.type !== ChannelType.STAGE) {
      throw new RpcError(RpcErrorCode.BAD_CHANNEL, "not a voice channel");
    }
    if (!channel.canConnect) throw new RpcError(RpcErrorCode.FORBIDDEN, "no connect permission");
    if (this.currentChannelId !== null && this.currentChannelId !== channel.id && a.force !== true) {
      throw new RpcError(RpcErrorCode.FORCE_REQUIRED, "force required");
    }
    this.lastNavigate = a.navigate === true;
    if (this.currentChannelId !== channel.id) this.joinChannel(channel.id);
    return this.channelObject(channel);
  }

  private joinChannel(channelId: string): void {
    const channel = this.requireChannel(channelId);
    if (this.currentChannelId !== null) this.leaveChannel();
    this.currentChannelId = channel.id;
    const self: MockMember = { user: this.world.self, nick: this.world.self.global_name ?? "", selfMute: false, selfDeaf: false };
    this.membersOf(channel.id).set(self.user.id, self);
    this.emit("VOICE_STATE_CREATE", this.voiceStateEntry(self), channel.id);
    this.emit("VOICE_CHANNEL_SELECT", { channel_id: channel.id, guild_id: channel.guild_id });
    this.setConnectionState("CONNECTING");
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => {
      if (this.currentChannelId === channel.id) this.setConnectionState("VOICE_CONNECTED");
    }, this.connectDelayMs);
  }

  private leaveChannel(): void {
    const channelId = this.currentChannelId;
    if (channelId === null) return;
    if (this.connectTimer) clearTimeout(this.connectTimer);
    const map = this.membersOf(channelId);
    const self = map.get(this.world.self.id);
    map.delete(this.world.self.id);
    this.currentChannelId = null;
    if (self) this.emit("VOICE_STATE_DELETE", this.voiceStateEntry(self), channelId);
    this.emit("VOICE_CHANNEL_SELECT", { channel_id: null, guild_id: null });
    this.setConnectionState("DISCONNECTED");
    if (this.videoActive) this.setVideoFromApp(false);
    if (this.screenshareActive) this.setScreenshareFromApp(false);
  }

  private cmdSelectText(a: Record<string, unknown>): RpcChannel | null {
    if (a.channel_id === null) return null;
    const channel = this.requireChannel(a.channel_id);
    if (channel.type !== ChannelType.TEXT && channel.type !== ChannelType.ANNOUNCEMENT) {
      throw new RpcError(RpcErrorCode.BAD_CHANNEL, "not a text channel");
    }
    this.lastTextChannelId = channel.id;
    return this.channelObject(channel);
  }

  private requireVoiceAndVideoRight(): void {
    if (this.currentChannelId === null) throw new RpcError(RpcErrorCode.BAD_CHANNEL, "not in voice");
    if (this.noVideoRight) throw new RpcError(RpcErrorCode.FORBIDDEN, "no right");
  }

  private buildIo(volume: number, deviceId: string, devices: readonly { id: string; name: string }[]): AudioIoSettings {
    return { device_id: deviceId, volume, available_devices: devices.map((d) => ({ ...d })) };
  }

  private buildVoiceSettings(): VoiceSettings {
    const ptt = this.voiceMode === "ptt";
    return {
      input: this.buildIo(this.inputVolume, this.inputDeviceId, this.world.inputDevices),
      output: this.buildIo(this.outputVolume, this.outputDeviceId, this.world.outputDevices),
      mode: {
        type: ptt ? "PUSH_TO_TALK" : "VOICE_ACTIVITY",
        auto_threshold: this.autoThreshold,
        threshold: this.threshold,
        shortcut: [],
        delay: this.pttDelay,
      },
      automatic_gain_control: this.autoGainControl,
      echo_cancellation: this.echoCancellation,
      noise_suppression: this.noiseSuppression,
      qos: false,
      silence_warning: false,
      deaf: this.deaf,
      mute: this.audioMuted || this.deaf,
      lolka: {
        voice_mode: this.voiceMode,
        mic_permission: "granted",
        input_volume_max: 200,
        output_volume_max: 200,
      },
    };
  }

  private buildConnectionStatus(): VoiceConnectionStatusData {
    return {
      state: this.connectionState,
      hostname: this.connectionState === "DISCONNECTED" ? null : "sfu.lolka.invalid",
      pings: [],
      average_ping: 0,
      last_ping: 0,
    };
  }

  private volumeValue(v: unknown): number {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 200) {
      throw new RpcError(RpcErrorCode.BAD_ARGS, "volume");
    }
    return v;
  }

  private deviceValue(v: unknown, devices: readonly { id: string }[]): string {
    if (typeof v !== "string" || !devices.some((d) => d.id === v)) throw new RpcError(RpcErrorCode.BAD_ARGS, "device");
    return v;
  }

  private cmdSetVoiceSettings(a: Record<string, unknown>, afterSend: Array<() => void>): VoiceSettings {
    const next = {
      audioMuted: this.audioMuted,
      deaf: this.deaf,
      inputVolume: this.inputVolume,
      outputVolume: this.outputVolume,
      inputDeviceId: this.inputDeviceId,
      outputDeviceId: this.outputDeviceId,
      voiceMode: this.voiceMode,
      noiseSuppression: this.noiseSuppression,
      echoCancellation: this.echoCancellation,
      autoGainControl: this.autoGainControl,
      autoThreshold: this.autoThreshold,
      threshold: this.threshold,
      pttDelay: this.pttDelay,
    };
    for (const [field, key] of [
      ["noise_suppression", "noiseSuppression"],
      ["echo_cancellation", "echoCancellation"],
      ["automatic_gain_control", "autoGainControl"],
    ] as const) {
      const v = a[field];
      if (v === undefined) continue;
      if (typeof v !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, field);
      next[key] = v;
    }
    for (const field of ["qos", "silence_warning"]) {
      if (a[field] !== undefined && typeof a[field] !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, field);
    }
    if (a.deaf !== undefined) {
      if (typeof a.deaf !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "deaf");
      next.deaf = a.deaf;
    }
    if (a.mute !== undefined) {
      if (typeof a.mute !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "mute");
      const effective = next.audioMuted || next.deaf;
      if (a.mute !== effective) {
        if (a.mute) next.audioMuted = true;
        else {
          next.audioMuted = false;
          next.deaf = false;
        }
      }
    }
    for (const dir of ["input", "output"] as const) {
      const part = a[dir];
      if (part === undefined) continue;
      if (!isObject(part)) throw new RpcError(RpcErrorCode.BAD_ARGS, dir);
      const extra = Object.keys(part).filter((k) => k !== "volume" && k !== "device_id");
      if (extra.length > 0) throw new RpcError(RpcErrorCode.BAD_ARGS, `"${extra[0]}" is not allowed`);
      if (part.volume !== undefined) {
        const v = this.volumeValue(part.volume);
        if (dir === "input") next.inputVolume = v;
        else next.outputVolume = v;
      }
      if (part.device_id !== undefined) {
        if (dir === "input") next.inputDeviceId = this.deviceValue(part.device_id, this.world.inputDevices);
        else next.outputDeviceId = this.deviceValue(part.device_id, this.world.outputDevices);
      }
    }
    if (a.mode !== undefined) {
      if (!isObject(a.mode)) throw new RpcError(RpcErrorCode.BAD_ARGS, "mode");
      const extra = Object.keys(a.mode).filter((k) => !["type", "auto_threshold", "threshold", "delay", "shortcut"].includes(k));
      if (extra.length > 0) throw new RpcError(RpcErrorCode.BAD_ARGS, `"${extra[0]}" is not allowed`);
      if (a.mode.auto_threshold !== undefined) {
        if (typeof a.mode.auto_threshold !== "boolean") throw new RpcError(RpcErrorCode.BAD_ARGS, "mode.auto_threshold");
        next.autoThreshold = a.mode.auto_threshold;
      }
      if (a.mode.threshold !== undefined) {
        const t = a.mode.threshold;
        if (typeof t !== "number" || t < -100 || t > 0) throw new RpcError(RpcErrorCode.BAD_ARGS, "mode.threshold");
        next.threshold = t;
      }
      if (a.mode.delay !== undefined) {
        const d = a.mode.delay;
        if (typeof d !== "number" || d < 0 || d > 2000) throw new RpcError(RpcErrorCode.BAD_ARGS, "mode.delay");
        next.pttDelay = d;
      }
      const type = a.mode.type;
      if (type !== undefined) {
        if (type === "PUSH_TO_TALK") next.voiceMode = "ptt";
        else if (type === "VOICE_ACTIVITY") {
          if (next.voiceMode !== "always_on") next.voiceMode = "voice_activation";
        } else throw new RpcError(RpcErrorCode.BAD_ARGS, "mode.type");
      }
    }
    if (a.lolka !== undefined) {
      if (!isObject(a.lolka) || Object.keys(a.lolka).some((k) => k !== "voice_mode")) {
        throw new RpcError(RpcErrorCode.BAD_ARGS, "lolka");
      }
      const mode = a.lolka.voice_mode;
      if (mode !== undefined) {
        if (mode !== "always_on" && mode !== "ptt" && mode !== "voice_activation") {
          throw new RpcError(RpcErrorCode.BAD_ARGS, "lolka.voice_mode");
        }
        next.voiceMode = mode;
      }
    }
    this.noiseSuppression = next.noiseSuppression;
    this.echoCancellation = next.echoCancellation;
    this.autoGainControl = next.autoGainControl;
    this.autoThreshold = next.autoThreshold;
    this.threshold = next.threshold;
    this.pttDelay = next.pttDelay;
    this.audioMuted = next.audioMuted;
    this.deaf = next.deaf;
    this.inputVolume = next.inputVolume;
    this.outputVolume = next.outputVolume;
    this.inputDeviceId = next.inputDeviceId;
    this.outputDeviceId = next.outputDeviceId;
    this.voiceMode = next.voiceMode;
    afterSend.push(() => this.emit("VOICE_SETTINGS_UPDATE", this.buildVoiceSettings()));
    return this.buildVoiceSettings();
  }

  private cmdSetUserVoice(a: Record<string, unknown>): unknown {
    if (typeof a.user_id !== "string" || a.user_id === "") throw new RpcError(RpcErrorCode.BAD_ARGS, "user_id");
    const volume = this.volumeValue(a.volume);
    if (a.user_id === this.world.self.id) throw new RpcError(RpcErrorCode.BAD_USER, `Invalid user id: ${a.user_id}`);
    this.userVolumes.set(a.user_id, volume);
    for (const [channelId, map] of this.members) {
      const m = map.get(a.user_id);
      if (m) this.emit("VOICE_STATE_UPDATE", this.voiceStateEntry(m), channelId);
    }
    return { user_id: a.user_id, volume, mute: false, pan: { left: 1, right: 1 } };
  }

  private cmdPlaySound(a: Record<string, unknown>): unknown {
    if (typeof a.sound_id !== "string") throw new RpcError(RpcErrorCode.BAD_ARGS, "sound_id");
    if (this.currentChannelId === null) throw new RpcError(RpcErrorCode.BAD_CHANNEL, "not in voice");
    const found = this.world.sounds.find(
      (s) => s.sound_id === a.sound_id && (a.guild_id === undefined || s.guild_id === a.guild_id),
    );
    if (!found || !found.available) throw new RpcError(RpcErrorCode.BAD_SOUND, "Invalid Sound.");
    this.lastSoundPlayed = { sound_id: found.sound_id, guild_id: found.guild_id };
    return null;
  }

  private cmdSetStatus(a: Record<string, unknown>, afterSend: Array<() => void>): unknown {
    const status = a.status;
    if (typeof status !== "string" || !(USER_STATUSES as readonly string[]).includes(status)) {
      throw new RpcError(RpcErrorCode.BAD_ARGS, "status");
    }
    const duration = a.duration_minutes ?? null;
    if (duration !== null && !(USER_STATUS_DURATIONS as readonly unknown[]).includes(duration)) {
      throw new RpcError(RpcErrorCode.BAD_ARGS, "duration_minutes");
    }
    this.status = status as UserStatus;
    this.lastStatusDuration = duration as number | null;
    afterSend.push(() => this.emit("lolka.USER_STATUS_UPDATE", { status: this.status }));
    return { status: this.status };
  }
}

export async function createMockRpcServer(options: MockRpcOptions = {}): Promise<MockRpcServer> {
  const server = new MockRpcServer(options);
  await server.listen();
  return server;
}
