import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PiClient } from "../src/pi-client";

class StubSocket {
  static instances: StubSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  readyState = 0;
  readonly sent: Array<Record<string, unknown>> = [];
  onopen: () => void = () => undefined;
  onmessage: (ev: { data: string }) => void = () => undefined;
  constructor(readonly url: string) {
    StubSocket.instances.push(this);
  }
  send(text: string): void {
    this.sent.push(JSON.parse(text) as Record<string, unknown>);
  }
  open(): void {
    this.readyState = 1;
    this.onopen();
  }
}

const original = (globalThis as { WebSocket?: unknown }).WebSocket;
const actionInfo = JSON.stringify({ action: "app.lolka.streamdeck.volume", context: "ctx", payload: { settings: { target: "input" }, controller: "Encoder" } });

beforeEach(() => {
  StubSocket.instances = [];
  (globalThis as { WebSocket: unknown }).WebSocket = StubSocket;
});
afterEach(() => {
  (globalThis as { WebSocket?: unknown }).WebSocket = original;
});

describe("PiClient", () => {
  it("сообщения, отправленные до открытия сокета, не теряются: уходят после регистрации и getSettings", () => {
    const client = new PiClient("1234", "uuid-1", "registerPropertyInspector", actionInfo);
    const socket = StubSocket.instances[0] as StubSocket;
    client.sendToPlugin({ t: "status" });
    client.sendToPlugin({ t: "list", list: "guilds" });
    client.save({ step: 10 });
    expect(socket.sent).toEqual([]);
    socket.open();
    expect(socket.sent.map((m) => m.event)).toEqual(["registerPropertyInspector", "getSettings", "sendToPlugin", "sendToPlugin", "setSettings"]);
    expect((socket.sent[2]?.payload as { t: string }).t).toBe("status");
    expect((socket.sent[3]?.payload as { list: string }).list).toBe("guilds");
  });

  it("getSettings, setSettings и sendToPlugin несут action действия", () => {
    const client = new PiClient("1234", "uuid-1", "registerPropertyInspector", actionInfo);
    const socket = StubSocket.instances[0] as StubSocket;
    socket.open();
    client.sendToPlugin({ t: "status" });
    client.save({ step: 5 });
    client.replaceSettings({ target: "output" });
    for (const m of socket.sent.filter((x) => x.event !== "registerPropertyInspector")) {
      expect(m.action, String(m.event)).toBe("app.lolka.streamdeck.volume");
      expect(m.context).toBe("uuid-1");
    }
    expect(socket.sent.filter((m) => m.event !== "registerPropertyInspector")).toHaveLength(4);
  });

  it("закрытый сокет сообщения не копит", () => {
    const client = new PiClient("1234", "uuid-1", "registerPropertyInspector", actionInfo);
    const socket = StubSocket.instances[0] as StubSocket;
    socket.readyState = 3;
    client.sendToPlugin({ t: "status" });
    socket.readyState = 1;
    socket.onopen();
    expect(socket.sent.map((m) => m.event)).toEqual(["registerPropertyInspector", "getSettings"]);
  });

  it("страница и регулятор определяются по действию и контроллеру", () => {
    const client = new PiClient("1", "u", "r", actionInfo);
    expect(client.page).toBe("volume");
    expect(client.isDial).toBe(true);
    const knob = new PiClient("1", "u", "r", JSON.stringify({ action: "com.lolka.streamdock.lolkax.user-volume-knob", context: "c", payload: { settings: {} } }));
    expect(knob.page).toBe("user-volume");
    expect(knob.isDial).toBe(true);
  });
});
