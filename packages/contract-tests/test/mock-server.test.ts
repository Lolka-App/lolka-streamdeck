import { afterEach, describe, expect, it } from "vitest";
import { SECOND_RESERVED_CLIENT_ID } from "../src/contract";
import { createMockRpcServer, type MockRpcServer } from "@lolka-streamdeck/mock-rpc";
import { RawRpcClient, errorCode } from "../src/raw-client";

const CLIENT = SECOND_RESERVED_CLIENT_ID;
const SCOPES = ["identify", "rpc", "rpc.voice.read", "rpc.voice.write"];
let server: MockRpcServer | null = null;
const clients: RawRpcClient[] = [];

async function start(options: Parameters<typeof createMockRpcServer>[0] = {}): Promise<MockRpcServer> {
  server = await createMockRpcServer({ port: 0, ...options });
  return server;
}
function client(s: MockRpcServer): RawRpcClient {
  const c = new RawRpcClient({ url: s.url, clientId: CLIENT });
  clients.push(c);
  return c;
}
async function authed(s: MockRpcServer): Promise<RawRpcClient> {
  const c = client(s);
  await c.ready;
  const { code } = await c.call<{ code: string }>("AUTHORIZE", { client_id: CLIENT, scopes: SCOPES });
  await c.call("AUTHENTICATE", { access_token: code });
  return c;
}

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server?.close();
  server = null;
});

describe("режимы чужого сервера", () => {
  it("foreign: READY без блока lolka", async () => {
    const s = await start({ mode: "foreign" });
    const ready = await client(s).ready;
    expect("lolka" in ready).toBe(false);
  });

  it("close-4000: закрывает соединение кодом 4000", async () => {
    const s = await start({ mode: "close-4000" });
    expect(await client(s).closed).toBe(4000);
  });

  it("неизвестный client_id закрывается кодом 4000", async () => {
    const s = await start();
    const c = new RawRpcClient({ url: s.url, clientId: "stranger" });
    clients.push(c);
    expect(await c.closed).toBe(4000);
  });

  it("запоминает все кадры, чтобы тест мог проверить, что AUTHORIZE не слали", async () => {
    const s = await start({ mode: "foreign" });
    const c = client(s);
    await c.ready;
    await c.request("GET_VOICE_SETTINGS", {});
    expect(s.framesFor("AUTHORIZE")).toHaveLength(0);
    expect(s.framesFor("GET_VOICE_SETTINGS")).toHaveLength(1);
  });
});

describe("согласие", () => {
  it("delay: разрешает после паузы, ничего не запоминая", async () => {
    const s = await start({ consent: "delay", consentDelayMs: 150 });
    const c = client(s);
    await c.ready;
    const t0 = Date.now();
    const reply = await c.request("AUTHORIZE", { client_id: CLIENT, scopes: SCOPES });
    expect(errorCode(reply)).toBeNull();
    expect(Date.now() - t0).toBeGreaterThanOrEqual(140);
  });

  it("remember: ответ «запретить» запоминается и повторный AUTHORIZE сразу получает 5000", async () => {
    const s = await start({ consent: "remember" });
    const c = client(s);
    await c.ready;
    const first = c.request("AUTHORIZE", { client_id: CLIENT, scopes: SCOPES }, undefined, 3000);
    await new Promise((r) => setTimeout(r, 50));
    s.answerConsent(CLIENT, false);
    expect(errorCode(await first)).toBe(5000);
    const t0 = Date.now();
    expect(errorCode(await c.request("AUTHORIZE", { client_id: CLIENT, scopes: SCOPES }))).toBe(5000);
    expect(Date.now() - t0).toBeLessThan(200);
    expect(s.consentDialogs.get(CLIENT)).toBe(1);
  });

  it("чужой код не подходит для AUTHENTICATE (4009)", async () => {
    const s = await start();
    const other = client(s);
    await other.ready;
    expect(errorCode(await other.request("AUTHENTICATE", { access_token: "mock-foreign" }))).toBe(4009);
  });
});

describe("сбои", () => {
  it("drop: команда остаётся без ответа, следующая отвечает", async () => {
    const s = await start();
    const c = await authed(s);
    s.addFault({ cmd: "GET_VOICE_SETTINGS", kind: "drop" });
    await expect(c.request("GET_VOICE_SETTINGS", {}, undefined, 200)).rejects.toThrow(/нет ответа/);
    expect(errorCode(await c.request("GET_VOICE_SETTINGS", {}))).toBeNull();
  });

  it("delay: ответ приходит позже", async () => {
    const s = await start();
    const c = await authed(s);
    s.addFault({ cmd: "GET_GUILDS", kind: "delay", delayMs: 200 });
    const t0 = Date.now();
    await c.call("GET_GUILDS");
    expect(Date.now() - t0).toBeGreaterThanOrEqual(190);
  });

  it("error: ограничение частоты 5011 на заданное число раз", async () => {
    const s = await start();
    const c = await authed(s);
    s.addFault({ cmd: "SET_VOICE_SETTINGS", kind: "error", code: 5011, times: 2 });
    expect(errorCode(await c.request("SET_VOICE_SETTINGS", { mute: true }))).toBe(5011);
    expect(errorCode(await c.request("SET_VOICE_SETTINGS", { mute: true }))).toBe(5011);
    expect(errorCode(await c.request("SET_VOICE_SETTINGS", { mute: true }))).toBeNull();
  });

  it("команда вне объявленного списка отвечает 4006, неизвестная – 4002", async () => {
    const s = await start({ commands: ["AUTHORIZE", "AUTHENTICATE", "GET_VOICE_SETTINGS"] });
    const c = await authed(s);
    expect(errorCode(await c.request("TOGGLE_VIDEO", {}))).toBe(4006);
    expect(errorCode(await c.request("NO_SUCH_COMMAND", {}))).toBe(4002);
    expect((await c.ready).lolka.commands).toHaveLength(3);
  });

  it("killAll обрывает соединения без кода закрытия", async () => {
    const s = await start();
    const c = await authed(s);
    s.killAll();
    expect(await c.closed).toBe(1006);
  });

  it("перезапуск на том же порту поднимает сервер заново", async () => {
    const s = await start();
    const port = s.listenPort;
    await s.close();
    server = await createMockRpcServer({ port });
    const c = client(server);
    expect((await c.ready).v).toBe(1);
  });
});

describe("мир", () => {
  it("уход из канала сбрасывает камеру и трансляцию", async () => {
    const s = await start();
    const c = await authed(s);
    await c.call("SELECT_VOICE_CHANNEL", { channel_id: "3001", force: false });
    await c.call("TOGGLE_VIDEO", {});
    await c.call("TOGGLE_SCREENSHARE", {});
    expect(s.video && s.screenshare).toBe(true);
    await c.call("SELECT_VOICE_CHANNEL", { channel_id: null });
    expect(s.video || s.screenshare).toBe(false);
  });

  it("закрытый канал отвечает 4006, недоступный звук 4018", async () => {
    const s = await start();
    const c = await authed(s);
    expect(errorCode(await c.request("SELECT_VOICE_CHANNEL", { channel_id: "3004", force: false }))).toBe(4006);
    await c.call("SELECT_VOICE_CHANNEL", { channel_id: "3001", force: false });
    expect(errorCode(await c.request("PLAY_SOUNDBOARD_SOUND", { sound_id: "9004", guild_id: "1001" }))).toBe(4018);
    expect(errorCode(await c.request("PLAY_SOUNDBOARD_SOUND", { sound_id: "9001", guild_id: "0" }))).toBeNull();
  });
});
