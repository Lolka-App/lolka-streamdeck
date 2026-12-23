import { spawn, type ChildProcess } from "node:child_process";
import { WebSocket, WebSocketServer } from "ws";

export interface HostMessage {
  event: string;
  context?: string;
  uuid?: string;
  action?: string;
  payload?: Record<string, unknown>;
  [key: string]: unknown;
}

export type Flavour = "elgato" | "mirabox";

export interface LaunchOptions {
  entry: string;
  cwd: string;
  pluginUuid: string;
  nodePath?: string;
  env?: Record<string, string>;
}

const DEVICE_ID = "FAKEDEVICE0001";

export class FakeHost {
  readonly messages: HostMessage[] = [];
  readonly stderr: string[] = [];
  private socket: WebSocket | null = null;
  private readonly inspectors = new Map<string, WebSocket>();
  private readonly storedSettings = new Map<string, Record<string, unknown>>();
  private readonly contextActions = new Map<string, string>();
  readonly rejected: HostMessage[] = [];
  private child: ChildProcess | null = null;
  private readonly server: WebSocketServer;
  private registered: Promise<void> | null = null;
  private resolveRegistered: () => void = () => undefined;

  private constructor(
    readonly flavour: Flavour,
    server: WebSocketServer,
  ) {
    this.server = server;
  }

  static async start(flavour: Flavour): Promise<FakeHost> {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const host = new FakeHost(flavour, server);
    host.registered = new Promise<void>((resolve) => {
      host.resolveRegistered = resolve;
    });
    server.on("connection", (ws) => {
      ws.once("message", (raw) => {
        const first = JSON.parse(raw.toString()) as HostMessage;
        if (first.event === "registerPropertyInspector") host.registerInspector(ws, first);
        else {
          host.socket = ws;
          host.onMessage(raw.toString());
          ws.on("message", (next) => host.onMessage(next.toString()));
        }
      });
    });
    return host;
  }

  get port(): number {
    const address = this.server.address();
    return typeof address === "object" && address ? address.port : 0;
  }

  private onMessage(text: string): void {
    const message = JSON.parse(text) as HostMessage;
    this.messages.push(message);
    if (message.event === "registerPlugin") {
      this.resolveRegistered();
      return;
    }
    if (message.event === "sendToPropertyInspector" && message.context) {
      this.inspectors.get(message.context)?.send(JSON.stringify(message));
    }
  }

  private registerInspector(ws: WebSocket, registration: HostMessage): void {
    const context = String(registration.uuid ?? "");
    this.inspectors.set(context, ws);
    const action = this.contextActions.get(context);
    if (action) this.send({ event: "propertyInspectorDidAppear", action, context, device: DEVICE_ID });
    ws.on("message", (raw) => {
      const message = JSON.parse(raw.toString()) as HostMessage;
      if (typeof message.action !== "string" || message.action === "") {
        this.rejected.push(message);
        return;
      }
      const forwardedAction = message.action;
      if (message.event === "getSettings") {
        ws.send(JSON.stringify({ event: "didReceiveSettings", action: forwardedAction, context, payload: { settings: this.storedSettings.get(context) ?? {}, coordinates: { column: 0, row: 0 }, isInMultiAction: false } }));
      } else if (message.event === "setSettings") {
        const settings = (message.payload ?? {}) as Record<string, unknown>;
        this.storedSettings.set(context, settings);
        this.send({ event: "didReceiveSettings", action: forwardedAction, context, device: DEVICE_ID, payload: { settings, coordinates: { column: 0, row: 0 }, isInMultiAction: false } });
      } else if (message.event === "sendToPlugin") {
        this.send({ event: "sendToPlugin", action: forwardedAction, context, payload: message.payload } as HostMessage);
      }
    });
    ws.on("close", () => {
      this.inspectors.delete(context);
      const current = this.contextActions.get(context);
      if (current && this.socket?.readyState === WebSocket.OPEN) {
        this.send({ event: "propertyInspectorDidDisappear", action: current, context, device: DEVICE_ID });
      }
    });
  }

  async launch(options: LaunchOptions): Promise<void> {
    const info = {
      application: {
        font: "Segoe UI",
        language: "ru",
        platform: "mac",
        platformVersion: "14.0.0",
        version: this.flavour === "elgato" ? "7.1.0.22000" : "3.10.191.0421",
      },
      plugin: { uuid: options.pluginUuid, version: "0.1.0.0" },
      devicePixelRatio: 2,
      colors: {
        buttonPressedBackgroundColor: "#303030",
        buttonPressedBorderColor: "#646464",
        buttonPressedTextColor: "#969696",
        disabledColor: "#007bff",
        highlightColor: "#f7821b",
        mouseDownColor: "#cf5a00",
      },
      devices: [{ id: DEVICE_ID, name: "Fake", size: { columns: 5, rows: 3 }, type: 0 }],
    };
    this.child = spawn(
      options.nodePath ?? process.execPath,
      [
        options.entry,
        "-port",
        String(this.port),
        "-pluginUUID",
        options.pluginUuid,
        "-registerEvent",
        "registerPlugin",
        "-info",
        JSON.stringify(info),
      ],
      { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: ["ignore", "ignore", "pipe"] },
    );
    this.child.stderr?.on("data", (chunk: Buffer) => this.stderr.push(chunk.toString()));
    const exited = new Promise<never>((_, reject) => {
      this.child?.once("exit", (code) => reject(new Error(`плагин завершился с кодом ${code}: ${this.stderr.join("")}`)));
    });
    exited.catch(() => undefined);
    await Promise.race([this.registered, exited, new Promise<never>((_, r) => setTimeout(() => r(new Error("плагин не зарегистрировался")), 8000))]);
  }

  send(message: HostMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) throw new Error("плагин не подключён");
    this.socket.send(JSON.stringify(message));
  }

  async waitFor(predicate: (m: HostMessage) => boolean, timeoutMs = 4000, what = "сообщение"): Promise<HostMessage> {
    const start = Date.now();
    for (;;) {
      const found = this.messages.find(predicate);
      if (found) return found;
      if (Date.now() - start > timeoutMs) throw new Error(`не дождались: ${what}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  forContext(context: string, event?: string): HostMessage[] {
    return this.messages.filter((m) => m.context === context && (event === undefined || m.event === event));
  }

  settingsOf(context: string): Record<string, unknown> {
    return this.storedSettings.get(context) ?? {};
  }

  async stop(): Promise<void> {
    for (const ws of this.inspectors.values()) ws.close();
    this.child?.kill();
    this.socket?.close();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private action(uuidPrefix: string, suffix: string): string {
    return `${uuidPrefix}.${suffix}`;
  }

  willAppear(
    prefix: string,
    suffix: string,
    context: string,
    options: { dial?: boolean; settings?: Record<string, unknown>; multi?: boolean; screen?: boolean } = {},
  ): void {
    const controller = options.dial ? (this.flavour === "elgato" ? "Encoder" : "Knob") : "Keypad";
    this.contextActions.set(context, this.action(prefix, suffix));
    if (options.settings) this.storedSettings.set(context, options.settings);
    this.send({
      event: "willAppear",
      action: this.action(prefix, suffix),
      context,
      device: DEVICE_ID,
      payload: {
        settings: options.settings ?? {},
        coordinates: { column: 0, row: 0 },
        controller,
        state: 0,
        isInMultiAction: options.multi ?? false,
        ...(this.flavour === "mirabox" && options.screen !== false ? { width: options.dial ? 200 : 144, height: options.dial ? 100 : 144 } : {}),
      },
    });
  }

  private actionEvent(event: string, prefix: string, suffix: string, context: string, payload: Record<string, unknown>): void {
    this.send({
      event,
      action: this.action(prefix, suffix),
      context,
      device: DEVICE_ID,
      payload: { settings: {}, coordinates: { column: 0, row: 0 }, ...payload },
    });
  }

  willDisappear(prefix: string, suffix: string, context: string): void {
    this.actionEvent("willDisappear", prefix, suffix, context, { controller: "Keypad", isInMultiAction: false });
  }

  keyDown(prefix: string, suffix: string, context: string, extra: Record<string, unknown> = {}): void {
    this.actionEvent("keyDown", prefix, suffix, context, { state: 0, isInMultiAction: false, ...extra });
  }

  keyUp(prefix: string, suffix: string, context: string, extra: Record<string, unknown> = {}): void {
    this.actionEvent("keyUp", prefix, suffix, context, { state: 0, isInMultiAction: false, ...extra });
  }

  dialRotate(prefix: string, suffix: string, context: string, ticks: number, pressed = false): void {
    const controller = this.flavour === "elgato" ? "Encoder" : "Knob";
    this.actionEvent("dialRotate", prefix, suffix, context, { controller, ticks, pressed });
  }

  dialDown(prefix: string, suffix: string, context: string): void {
    this.actionEvent("dialDown", prefix, suffix, context, { controller: this.flavour === "elgato" ? "Encoder" : "Knob" });
  }

  dialUp(prefix: string, suffix: string, context: string): void {
    this.actionEvent("dialUp", prefix, suffix, context, { controller: this.flavour === "elgato" ? "Encoder" : "Knob" });
  }

  touchTap(prefix: string, suffix: string, context: string, hold: boolean): void {
    this.actionEvent("touchTap", prefix, suffix, context, { controller: "Encoder", tapPos: [10, 10], hold });
  }

  didReceiveSettings(prefix: string, suffix: string, context: string, settings: Record<string, unknown>): void {
    this.actionEvent("didReceiveSettings", prefix, suffix, context, { settings, isInMultiAction: false });
  }

  propertyInspectorDidAppear(prefix: string, suffix: string, context: string): void {
    this.send({ event: "propertyInspectorDidAppear", action: this.action(prefix, suffix), context, device: DEVICE_ID });
  }

  propertyInspectorDidDisappear(prefix: string, suffix: string, context: string): void {
    this.send({ event: "propertyInspectorDidDisappear", action: this.action(prefix, suffix), context, device: DEVICE_ID });
  }

  sendToPlugin(prefix: string, suffix: string, context: string, payload: unknown): void {
    this.send({ event: "sendToPlugin", action: this.action(prefix, suffix), context, payload } as HostMessage);
  }

  applicationDidLaunch(application: string): void {
    this.send({ event: "applicationDidLaunch", payload: { application } });
  }

  applicationDidTerminate(application: string): void {
    this.send({ event: "applicationDidTerminate", payload: { application } });
  }

  systemDidWakeUp(): void {
    this.send({ event: "systemDidWakeUp" });
  }
}
