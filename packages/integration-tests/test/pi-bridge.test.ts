import { afterEach, describe, expect, it } from "vitest";
import { PiBridge, type PiReply } from "@lolka-streamdeck/core";
import { createRig, sleep, waitFor } from "./helpers";

const t = createRig();
afterEach(() => t.cleanup());

async function connected(options?: Parameters<typeof t.mock>[0]) {
  const mock = await t.mock(options);
  const manager = t.manager([mock.listenPort]);
  manager.start();
  await waitFor(() => manager.isConnected);
  let launched = 0;
  const bridge = new PiBridge(manager, { launch: () => { launched++; } });
  const replies: PiReply[] = [];
  const send = (r: PiReply): void => void replies.push(r);
  return { mock, manager, bridge, replies, send, launched: () => launched };
}

describe("PiBridge", () => {
  it("статус: русский текст по состоянию", async () => {
    const { bridge, replies, send } = await connected();
    await bridge.handle({ t: "status" }, send);
    expect(replies[0]).toEqual({ t: "status", state: "connected", text: "Подключено к Lolka X" });
  });

  it("watch присылает статус сразу и при каждой смене состояния", async () => {
    const { bridge, replies, send, mock } = await connected();
    const stop = bridge.watch(send);
    expect(replies).toHaveLength(1);
    mock.setLoggedOut(true);
    await waitFor(() => replies.some((r) => r.t === "status" && r.state === "logged-out"));
    stop();
    const count = replies.length;
    mock.setLoggedOut(false);
    await sleep(200);
    expect(replies.length).toBe(count);
  });

  it("серверы, каналы по виду, звуки по серверам", async () => {
    const { bridge, replies, send } = await connected();
    await bridge.handle({ t: "list", list: "guilds" }, send);
    expect(replies[0]).toMatchObject({ list: "guilds", items: [{ id: "1000", name: "Тестовый сервер" }, { id: "1001" }] });
    await bridge.handle({ t: "list", list: "channels", guildId: "1000", kind: "text" }, send);
    const text = replies[1] as Extract<PiReply, { t: "list" }>;
    expect(text.items.map((i) => i.id)).toEqual(["2003", "2001", "2002"]);
    expect(text.items.find((i) => i.id === "2003")?.group).toBeUndefined();
    expect(text.items.find((i) => i.id === "2001")?.group).toBe("Текстовые");
    await bridge.handle({ t: "list", list: "channels", guildId: "1000", kind: "voice" }, send);
    expect((replies[2] as Extract<PiReply, { t: "list" }>).items.map((i) => i.id)).toEqual(["3001", "3002", "3003", "3004"]);
    await bridge.handle({ t: "list", list: "sounds" }, send);
    const sounds = (replies[3] as Extract<PiReply, { t: "list" }>).items;
    expect(sounds.map((s) => s.group)).toEqual(["Стандартные", "Стандартные", "Тестовый сервер"]);
    expect(sounds.find((s) => s.id === "9004")).toBeUndefined();
  });

  it("устройства по типу и собеседники без себя", async () => {
    const { bridge, replies, send, mock, manager } = await connected();
    await bridge.handle({ t: "list", list: "devices", target: "output" }, send);
    expect((replies[0] as Extract<PiReply, { t: "list" }>).items.map((i) => i.id)).toEqual(["default", "out-headset"]);
    mock.joinFromApp("3001");
    await waitFor(() => manager.store.state.channel?.id === "3001");
    await bridge.handle({ t: "list", list: "users" }, send);
    expect((replies[1] as Extract<PiReply, { t: "list" }>).items.map((i) => i.id).sort()).toEqual(["200", "201"]);
  });

  it("без связи списки Lolka X отвечают текстом состояния, а не падают", async () => {
    const mock = await t.mock({ loggedOut: true });
    const manager = t.manager([mock.listenPort]);
    const bridge = new PiBridge(manager, { launch: () => undefined });
    const replies: PiReply[] = [];
    await bridge.handle({ t: "list", list: "guilds" }, (r) => void replies.push(r));
    expect(replies[0]).toEqual({ t: "list", list: "guilds", items: [], error: "Lolka X не запущена. Открой Lolka X – кнопки заработают сами" });
  });

  it("ошибка Lolka X – свой русский текст", async () => {
    const { bridge, replies, send, mock } = await connected();
    mock.addFault({ cmd: "GET_GUILDS", kind: "error", code: 5011 });
    await bridge.handle({ t: "list", list: "guilds" }, send);
    expect(replies[0]).toMatchObject({ error: "Слишком часто, подожди секунду", items: [] });
  });

  it("launch вызывает запуск, мусор игнорируется", async () => {
    const { bridge, replies, send, launched } = await connected();
    await bridge.handle({ t: "launch" }, send);
    expect(launched()).toBe(1);
    await bridge.handle({ t: "что-то" }, send);
    await bridge.handle("строка", send);
    await bridge.handle(null, send);
    expect(replies).toHaveLength(0);
  });

  it("retryAuth в состоянии «подключено» не шлёт AUTHORIZE, а только отвечает статусом", async () => {
    const { bridge, replies, send, mock } = await connected();
    const before = mock.framesFor("AUTHORIZE").length;
    await bridge.handle({ t: "retryAuth" }, send);
    expect(mock.framesFor("AUTHORIZE")).toHaveLength(before);
    expect(replies[0]).toMatchObject({ t: "status", state: "connected" });
  });

  it("retryAuth после отказа шлёт AUTHORIZE с prompt и возвращает свежий статус", async () => {
    const mock = await t.mock({ consent: "deny" });
    const manager = t.manager([mock.listenPort]);
    manager.start();
    await waitFor(() => manager.connection === "denied");
    mock.setConsentMode("allow");
    const bridge = new PiBridge(manager, { launch: () => undefined });
    const replies: PiReply[] = [];
    await bridge.handle({ t: "retryAuth" }, (r) => void replies.push(r));
    expect(replies[0]).toMatchObject({ t: "status", state: "connected" });
    expect(mock.framesFor("AUTHORIZE")[1]?.frame.args).toMatchObject({ prompt: "consent" });
  });
});
