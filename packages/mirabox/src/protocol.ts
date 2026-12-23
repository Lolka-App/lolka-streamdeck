import { WebSocket } from "ws";

export interface RegistrationParameters {
  port: string;
  pluginUUID: string;
  registerEvent: string;
  info: unknown;
}

export function parseRegistration(argv: readonly string[]): RegistrationParameters {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length - 1; i++) {
    const key = argv[i];
    if (key === "-port" || key === "-pluginUUID" || key === "-registerEvent" || key === "-info") {
      values.set(key, argv[i + 1] ?? "");
      i++;
    }
  }
  const port = values.get("-port");
  const pluginUUID = values.get("-pluginUUID");
  const registerEvent = values.get("-registerEvent");
  const info = values.get("-info");
  if (!port || !pluginUUID || !registerEvent || info === undefined) {
    throw new Error("Не хватает параметров запуска: нужны -port, -pluginUUID, -registerEvent и -info");
  }
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(info);
  } catch {}
  return { port, pluginUUID, registerEvent, info: parsed };
}

export interface HostEvent {
  event: string;
  action?: string;
  context?: string;
  device?: string;
  payload?: Record<string, unknown>;
}

type Listener = (event: HostEvent) => void;

export class MiraboxClient {
  private socket: WebSocket | null = null;
  private readonly listeners = new Map<string, Listener[]>();
  readonly sizes = new Map<string, { width: number; height: number }>();
  opened = false;

  constructor(private readonly registration: RegistrationParameters) {}

  on(event: string, listener: Listener): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${this.registration.port}`);
      this.socket = socket;
      socket.on("open", () => {
        this.opened = true;
        socket.send(JSON.stringify({ event: this.registration.registerEvent, uuid: this.registration.pluginUUID }));
        resolve();
      });
      socket.on("error", reject);
      socket.on("message", (raw) => this.onMessage(raw.toString()));
      socket.on("close", () => this.emit({ event: "connectionClosed" }));
    });
  }

  private onMessage(text: string): void {
    let event: HostEvent;
    try {
      event = JSON.parse(text) as HostEvent;
    } catch {
      return;
    }
    if (typeof event.event !== "string") return;
    if (event.event === "willAppear" && event.context) {
      const { width, height } = event.payload ?? {};
      if (typeof width === "number" && typeof height === "number" && width > 0 && height > 0) {
        this.sizes.set(event.context, { width, height });
      }
    }
    this.emit(event);
    if (event.event === "willDisappear" && event.context) this.sizes.delete(event.context);
  }

  private emit(event: HostEvent): void {
    for (const listener of this.listeners.get(event.event) ?? []) listener(event);
  }

  send(message: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  setImage(context: string, dataUrl: string): void {
    this.send({ event: "setImage", context, payload: { image: dataUrl, target: 0 } });
  }

  setState(context: string, state: number): void {
    this.send({ event: "setState", context, payload: { state } });
  }

  showAlert(context: string): void {
    this.send({ event: "showAlert", context });
  }

  showOk(context: string): void {
    this.send({ event: "showOk", context });
  }

  setSettings(context: string, payload: Record<string, unknown>): void {
    this.send({ event: "setSettings", context, payload });
  }

  sendToPropertyInspector(context: string, action: string, payload: unknown): void {
    this.send({ event: "sendToPropertyInspector", context, action, payload });
  }

  close(): void {
    this.socket?.close();
  }
}
