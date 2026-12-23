import { describe, expect, it } from "vitest";
import { RpcClient, RpcClosedError, RpcRequestError, RpcTimeoutError, type RpcSocket } from "../src/index";

function fakeSocket(): { socket: RpcSocket; sent: string[]; emit(text: string): void; closeWith(code: number): void } {
  const sent: string[] = [];
  let onMessage: (text: string) => void = () => undefined;
  let onClose: (code: number, reason: string) => void = () => undefined;
  const socket: RpcSocket = {
    send: (text) => void sent.push(text),
    close: () => undefined,
    terminate: () => undefined,
    ping: () => undefined,
    onOpen: () => undefined,
    onMessage: (cb) => {
      onMessage = cb;
    },
    onClose: (cb) => {
      onClose = cb;
    },
    onError: () => undefined,
    onPong: () => undefined,
  };
  return { socket, sent, emit: (text) => onMessage(text), closeWith: (code) => onClose(code, "") };
}

describe("RpcClient", () => {
  it("сопоставляет ответы по nonce, даже если они пришли в другом порядке", async () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    const a = client.request("GET_GUILDS", {});
    const b = client.request("GET_VOICE_SETTINGS", {});
    const [first, second] = f.sent.map((s) => JSON.parse(s) as { nonce: string; cmd: string });
    f.emit(JSON.stringify({ cmd: "GET_VOICE_SETTINGS", data: { x: 2 }, evt: null, nonce: second?.nonce }));
    f.emit(JSON.stringify({ cmd: "GET_GUILDS", data: { guilds: [] }, evt: null, nonce: first?.nonce }));
    await expect(a).resolves.toEqual({ guilds: [] });
    await expect(b).resolves.toEqual({ x: 2 });
  });

  it("ошибка сервера становится RpcRequestError с кодом", async () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    const p = client.request("GET_CHANNEL", { channel_id: "1" });
    const sent = JSON.parse(f.sent[0] ?? "{}") as { nonce: string };
    f.emit(JSON.stringify({ cmd: "GET_CHANNEL", evt: "ERROR", data: { code: 4005, message: "x" }, nonce: sent.nonce }));
    await expect(p).rejects.toMatchObject({ code: 4005 });
    await expect(p).rejects.toBeInstanceOf(RpcRequestError);
  });

  it("по таймауту отклоняет запрос, а поздний ответ игнорирует", async () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    const p = client.request("GET_GUILDS", {}, { timeoutMs: 20 });
    await expect(p).rejects.toBeInstanceOf(RpcTimeoutError);
    const sent = JSON.parse(f.sent[0] ?? "{}") as { nonce: string };
    expect(() => f.emit(JSON.stringify({ cmd: "GET_GUILDS", data: {}, evt: null, nonce: sent.nonce }))).not.toThrow();
  });

  it("закрытие сокета отклоняет все ожидающие запросы и все следующие", async () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    let closedCode = 0;
    client.onClosed((code) => (closedCode = code));
    const p = client.request("GET_GUILDS", {});
    f.closeWith(4003);
    await expect(p).rejects.toBeInstanceOf(RpcClosedError);
    await expect(client.request("GET_GUILDS", {})).rejects.toBeInstanceOf(RpcClosedError);
    expect(closedCode).toBe(4003);
  });

  it("ответ без поля data считается результатом null", async () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    const p = client.request("TOGGLE_VIDEO", {});
    const sent = JSON.parse(f.sent[0] ?? "{}") as { nonce: string };
    f.emit(JSON.stringify({ cmd: "TOGGLE_VIDEO", evt: null, nonce: sent.nonce }));
    await expect(p).resolves.toBeNull();
  });

  it("передаёт события и не падает на мусоре", () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    const seen: string[] = [];
    client.onDispatch((frame) => seen.push(frame.evt));
    f.emit("не json");
    f.emit(JSON.stringify({ cmd: "DISPATCH", evt: "VIDEO_STATE_UPDATE", data: { active: true }, nonce: null }));
    expect(seen).toEqual(["VIDEO_STATE_UPDATE"]);
  });

  it("у SELECT_VOICE_CHANNEL таймаут 15 секунд (дольше серверных 10), у остальных 5 секунд, а у AUTHORIZE таймаута нет", async () => {
    const f = fakeSocket();
    const client = new RpcClient(f.socket);
    const calls: number[] = [];
    const original = globalThis.setTimeout;
    globalThis.setTimeout = ((fn: () => void, ms?: number) => {
      calls.push(ms ?? 0);
      return original(fn, 1_000_000);
    }) as unknown as typeof setTimeout;
    try {
      void client.request("GET_GUILDS", {}).catch(() => undefined);
      void client.request("SELECT_VOICE_CHANNEL", { channel_id: null }).catch(() => undefined);
      void client.request("AUTHORIZE", { client_id: "x" }).catch(() => undefined);
    } finally {
      globalThis.setTimeout = original;
    }
    expect(calls).toEqual([5000, 15_000]);
    f.closeWith(1006);
  });
});
