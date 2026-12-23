import { afterEach, describe, expect, it } from "vitest";
import { createMockRpcServer } from "@lolka-streamdeck/mock-rpc";
import {
  RPC_COMMANDS,
  RPC_EVENTS,
  RpcNotConnectedError,
  createWsSocket,
  defaultPorts,
  type RpcSocket,
} from "@lolka-streamdeck/core";
import { createRig, sleep, waitFor } from "./helpers";

const t = createRig();
afterEach(() => t.cleanup());

describe("поиск Lolka X", () => {
  it("находит Lolka X за двумя чужими серверами, ничего им не отправляя", async () => {
    const fakeA = await t.mock({ mode: "close-4000" });
    const fakeB = await t.mock({ mode: "foreign" });
    const lolka = await t.mock();
    const m = t.manager([fakeA.listenPort, fakeB.listenPort, lolka.listenPort]);
    m.start();
    await waitFor(() => m.isConnected, 3000, "подключение");
    expect(m.store.state.selfUserId).toBe("100");
    expect(m.store.state.port).toBe(lolka.listenPort);
    expect(fakeA.received).toHaveLength(0);
    expect(fakeB.received).toHaveLength(0);
    expect(fakeB.framesFor("AUTHORIZE")).toHaveLength(0);
    expect(lolka.framesFor("AUTHORIZE")).toHaveLength(1);
  });

  it("сервер без блока lolka в READY никогда не получает AUTHORIZE и состояние остаётся «не найдена»", async () => {
    const foreign = await t.mock({ mode: "foreign" });
    const m = t.manager([foreign.listenPort]);
    m.start();
    await sleep(400);
    expect(m.connection).toBe("disconnected");
    expect(foreign.received).toHaveLength(0);
  });

  it("первым пробует последний удачный порт", async () => {
    const a = await t.mock();
    const b = await t.mock();
    const m = t.manager([a.listenPort, b.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    expect(m.store.state.port).toBe(a.listenPort);
    await a.close();
    await waitFor(() => m.store.state.port === b.listenPort && m.isConnected, 3000, "переезд на второй порт");
  });
});

describe("переподключение", () => {
  it("после обрыва сервера возвращается сама, как только он поднялся на том же порту", async () => {
    const s = await t.mock();
    const port = s.listenPort;
    const m = t.manager([port]);
    m.start();
    await waitFor(() => m.isConnected);
    let lost = 0;
    m.connectionLost.on(() => lost++);
    const seen: Array<{ connection: string; voiceSettings: unknown }> = [];
    m.store.subscribe((state) => seen.push({ connection: state.connection, voiceSettings: state.voiceSettings }));
    s.killAll();
    await waitFor(() => lost === 1, 3000, "потеря соединения");
    expect(seen.some((x) => x.connection === "disconnected" && x.voiceSettings === null)).toBe(true);
    await s.close();
    await sleep(150);
    const again = await createMockRpcServer({ port });
    t.rig.servers.push(again);
    await waitFor(() => m.isConnected, 3000, "возврат после перезапуска");
  });

  it("закрытие кодом 1000 (вход или выход из аккаунта) ведёт к быстрому переподключению", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    s.disconnectAll(1000);
    await waitFor(() => s.framesFor("AUTHORIZE").length === 2 && m.isConnected, 3000, "второй вход");
  });

  it("отзыв согласия (4003): сервер отвечает 5000 без окна, плагин в denied и больше не спрашивает", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    s.revokeConsent("1001");
    await waitFor(() => m.connection === "denied", 3000, "denied после отзыва");
    await sleep(200);
    expect(s.framesFor("AUTHORIZE")).toHaveLength(2);
    expect(s.consentDialogs.get("1001") ?? 0).toBe(0);
  });

  it("applicationDidTerminate сразу делает кнопки серыми", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort], { backoffMs: [5000] });
    m.start();
    await waitFor(() => m.isConnected);
    m.notifyApplicationTerminated();
    expect(m.connection).toBe("disconnected");
  });

  it("applicationDidLaunch подключает без ожидания паузы между попытками", async () => {
    const s = await t.mock();
    const port = s.listenPort;
    await s.close();
    t.rig.servers.length = 0;
    const m = t.manager([port], { backoffMs: [60_000] });
    m.start();
    await waitFor(() => m.connection === "disconnected");
    const again = await createMockRpcServer({ port });
    t.rig.servers.push(again);
    m.notifyApplicationLaunched();
    await waitFor(() => m.isConnected, 2000, "подключение после запуска");
  });

  it("после системного сна начинает сессию заново", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    m.notifySystemWake();
    await waitFor(() => s.framesFor("AUTHORIZE").length === 2 && m.isConnected, 3000, "вход после сна");
  });

  it("не бегает по кругу, если сервер каждый раз сразу закрывает соединение", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort], { minSessionGapMs: 100 });
    s.addFault({ cmd: "AUTHORIZE", kind: "error", code: 1000, times: Infinity });
    m.start();
    await sleep(500);
    expect(s.framesFor("AUTHORIZE").length).toBeLessThan(8);
  });
});

describe("согласие", () => {
  it("отказ: состояние denied, повторов нет ни на том же, ни на новом соединении", async () => {
    const s = await t.mock({ consent: "deny" });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.connection === "denied");
    await sleep(200);
    expect(s.framesFor("AUTHORIZE")).toHaveLength(1);
    s.disconnectAll(1000);
    await waitFor(() => s.listConnections().length === 1 && m.connection === "denied", 3000, "новая сессия в denied");
    await sleep(150);
    expect(s.framesFor("AUTHORIZE")).toHaveLength(1);
  });

  it("«Попробовать снова» отправляет новый AUTHORIZE, и после согласия всё работает", async () => {
    const s = await t.mock({ consent: "deny" });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.connection === "denied");
    s.setConsentMode("allow");
    await m.retryAuth();
    expect(m.isConnected).toBe(true);
    expect(s.framesFor("AUTHORIZE")).toHaveLength(2);
    expect(s.framesFor("AUTHORIZE")[0]?.frame.args).toEqual({ client_id: "1001" });
    expect(s.framesFor("AUTHORIZE")[1]?.frame.args).toEqual({ client_id: "1001", prompt: "consent" });
  });

  it("нажатие на кнопку в состоянии denied просит согласие заново", async () => {
    const s = await t.mock({ consent: "deny" });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.connection === "denied");
    s.setConsentMode("allow");
    m.nudge();
    await waitFor(() => m.isConnected);
    expect(s.framesFor("AUTHORIZE")).toHaveLength(2);
    expect(s.framesFor("AUTHORIZE")[1]?.frame.args).toMatchObject({ prompt: "consent" });
  });

  it("пока окно согласия открыто, состояние «ждём согласия», а после ответа – connected", async () => {
    const s = await t.mock({ consent: "remember" });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.connection === "awaiting-consent");
    s.answerConsent("1001", true);
    await waitFor(() => m.isConnected);
  });

  it("запомненное согласие не показывает «ждём согласия»", async () => {
    const s = await t.mock({ consent: "allow" });
    const m = t.manager([s.listenPort], { awaitingConsentAfterMs: 500 });
    const seen = new Set<string>();
    m.store.subscribe((state) => seen.add(state.connection));
    m.start();
    await waitFor(() => m.isConnected);
    expect(seen.has("awaiting-consent")).toBe(false);
  });
});

describe("состояния сервера", () => {
  it("READY без нужной команды даёт outdated и не пытается входить", async () => {
    const commands = RPC_COMMANDS.filter((c) => c !== "SET_VOICE_SETTINGS");
    const s = await t.mock({ commands });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.connection === "outdated");
    expect(s.framesFor("AUTHORIZE")).toHaveLength(0);
  });

  it("выход из аккаунта (закрытие 1000 «User logged out») – logged-out, пока сервер не вернётся", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    s.setLoggedOut(true);
    await waitFor(() => m.connection === "logged-out");
    await sleep(250);
    expect(m.connection).toBe("logged-out");
    s.setLoggedOut(false);
    await waitFor(() => m.isConnected, 3000, "после входа");
  });

  it("если никто не слушает порт, это «не найдена», а не «войди»", async () => {
    const s = await t.mock({ loggedOut: true });
    const m = t.manager([s.listenPort]);
    m.start();
    await sleep(250);
    expect(m.connection).toBe("disconnected");
  });

  it("Lolka X с более новым протоколом: плагин просит обновиться и ничего не шлёт", async () => {
    const s = await t.mock({ protocol: 2 });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.connection === "plugin-outdated");
    expect(s.received).toHaveLength(0);
  });

  it("порты перебираются с 6472 вниз к 6463", () => {
    expect(defaultPorts()).toEqual([6472, 6471, 6470, 6469, 6468, 6467, 6466, 6465, 6464, 6463]);
  });

  it("запрос до подключения отклоняется", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort]);
    await expect(m.request("GET_VOICE_SETTINGS", {})).rejects.toBeInstanceOf(RpcNotConnectedError);
  });
});

describe("снимок и подписки", () => {
  it("кладёт в состояние настройки голоса и текущий канал и следит за событиями", async () => {
    const s = await t.mock();
    s.joinFromApp("3001");
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    expect(m.store.state.voiceSettings?.mute).toBe(false);
    expect(m.store.state.channel?.id).toBe("3001");
    expect(m.store.state.voiceStates.size).toBe(3);
    s.changeVoiceSettingsFromApp({ mute: true });
    await waitFor(() => m.store.state.voiceSettings?.mute === true);
    s.setVideoFromApp(true);
    await waitFor(() => m.store.state.video === true);
    s.setStatusFromApp("dnd");
    await waitFor(() => m.store.state.status === "dnd");
    s.setScreenshareFromApp(true);
    await waitFor(() => m.store.state.screenshare === true);
  });

  it("подписывается только на объявленные события", async () => {
    const events = RPC_EVENTS.filter((e) => e !== "VIDEO_STATE_UPDATE" && e !== "lolka.USER_STATUS_UPDATE");
    const s = await t.mock({ events });
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    const subscribed = s.framesFor("SUBSCRIBE").map((f) => f.frame.evt);
    expect(subscribed).not.toContain("VIDEO_STATE_UPDATE");
    expect(subscribed).not.toContain("lolka.USER_STATUS_UPDATE");
    expect(subscribed).toContain("VOICE_SETTINGS_UPDATE");
  });

  it("подписки на события канала живут, пока их держит кнопка, и переезжают вместе с каналом", async () => {
    const s = await t.mock();
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    const channelSubs = (): string[] =>
      s.listConnections().flatMap((c) => c.subscriptions).filter((k) => k.includes(":"));
    expect(channelSubs()).toEqual([]);

    const release = m.retainChannelEvents("mute", ["SPEAKING_START", "SPEAKING_STOP"]);
    s.joinFromApp("3001");
    await waitFor(() => channelSubs().length === 2, 3000, "подписки на 3001");
    expect(channelSubs().sort()).toEqual(["SPEAKING_START:3001", "SPEAKING_STOP:3001"]);

    s.setSpeaking("3001", "200", true);
    await waitFor(() => m.store.state.speaking.has("200"));
    s.setSpeaking("3001", "200", false);
    await waitFor(() => !m.store.state.speaking.has("200"));

    s.leaveFromApp();
    await waitFor(() => channelSubs().length === 0, 3000, "подписки сняты");
    s.joinFromApp("3002");
    await waitFor(() => channelSubs().length === 2);
    expect(channelSubs().sort()).toEqual(["SPEAKING_START:3002", "SPEAKING_STOP:3002"]);

    release();
    await waitFor(() => channelSubs().length === 0, 3000, "кнопка отпустила подписки");
  });

  it("список участников обновляется событиями VOICE_STATE_*", async () => {
    const s = await t.mock();
    s.joinFromApp("3001");
    const m = t.manager([s.listenPort]);
    m.start();
    await waitFor(() => m.isConnected);
    m.retainChannelEvents("user-volume", ["VOICE_STATE_CREATE", "VOICE_STATE_UPDATE", "VOICE_STATE_DELETE"]);
    await waitFor(() => s.listConnections().some((c) => c.subscriptions.includes("VOICE_STATE_UPDATE:3001")));
    s.memberLeave("3001", "200");
    await waitFor(() => !m.store.state.voiceStates.has("200"));
    s.memberJoin("3001", "200");
    await waitFor(() => m.store.state.voiceStates.has("200"));
  });
});

describe("живость", () => {
  it("если pong не приходит, соединение сбрасывается и поднимается заново", async () => {
    const s = await t.mock();
    let sockets = 0;
    const deaf = (url: string): RpcSocket => {
      sockets++;
      const real = createWsSocket(url);
      return { ...real, onPong: () => undefined };
    };
    const m = t.manager([s.listenPort], { createSocket: deaf, pingIntervalMs: 40, pongTimeoutMs: 40 });
    m.start();
    await waitFor(() => m.isConnected);
    await waitFor(() => sockets >= 3, 3000, "переподключения из-за тишины");
  });
});
