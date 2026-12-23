
export interface ActionInfo {
  action: string;
  context: string;
  payload: { settings: Record<string, unknown>; controller?: string };
}

type Handler = (message: unknown) => void;

export class PiClient {
  readonly info: ActionInfo;
  settings: Record<string, unknown>;
  private readonly socket: WebSocket;
  private readonly messageHandlers: Handler[] = [];
  private readonly settingsHandlers: Array<(settings: Record<string, unknown>) => void> = [];
  private readonly queue: string[] = [];

  constructor(
    port: string,
    private readonly uuid: string,
    registerEvent: string,
    actionInfo: string,
  ) {
    this.info = JSON.parse(actionInfo) as ActionInfo;
    this.settings = { ...this.info.payload.settings };
    this.socket = new WebSocket(`ws://127.0.0.1:${port}`);
    this.socket.onopen = () => {
      this.socket.send(JSON.stringify({ event: registerEvent, uuid: this.uuid }));
      this.socket.send(JSON.stringify({ event: "getSettings", action: this.info.action, context: this.uuid }));
      for (const text of this.queue.splice(0)) this.socket.send(text);
    };
    this.socket.onmessage = (ev) => this.onMessage(String(ev.data));
  }

  get isDial(): boolean {
    const controller = this.info.payload.controller;
    return controller === "Encoder" || controller === "Knob" || this.info.action.endsWith("-knob");
  }

  get page(): string {
    const last = this.info.action.split(".").pop() ?? "";
    return last.endsWith("-knob") ? last.slice(0, -"-knob".length) : last;
  }

  onPluginMessage(handler: Handler): void {
    this.messageHandlers.push(handler);
  }

  onSettings(handler: (settings: Record<string, unknown>) => void): void {
    this.settingsHandlers.push(handler);
  }

  save(patch: Record<string, unknown>): void {
    this.settings = { ...this.settings, ...patch };
    this.send({ event: "setSettings", action: this.info.action, context: this.uuid, payload: this.settings });
  }

  replaceSettings(settings: Record<string, unknown>): void {
    this.settings = settings;
    this.send({ event: "setSettings", action: this.info.action, context: this.uuid, payload: this.settings });
  }

  sendToPlugin(payload: unknown): void {
    this.send({ event: "sendToPlugin", action: this.info.action, context: this.uuid, payload });
  }

  private send(message: unknown): void {
    const text = JSON.stringify(message);
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(text);
    else if (this.socket.readyState === WebSocket.CONNECTING) this.queue.push(text);
  }

  private onMessage(text: string): void {
    let message: { event?: string; payload?: unknown };
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message.event === "didReceiveSettings") {
      const settings = (message.payload as { settings?: Record<string, unknown> } | undefined)?.settings ?? {};
      this.settings = settings;
      for (const handler of this.settingsHandlers) handler(settings);
    } else if (message.event === "sendToPropertyInspector") {
      for (const handler of this.messageHandlers) handler(message.payload);
    }
  }
}
