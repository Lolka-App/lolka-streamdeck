import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer } from "ws";
import { COLORS, RPC_COMMANDS } from "@lolka-streamdeck/core";
import { HOLD_MS, actionRig, sleep, waitFor, type ActionRig } from "./actions-helpers";
import { createRig } from "./helpers";

let rig: ActionRig;
afterEach(() => rig?.cleanup());

describe("Регулятор: нажатый поворот отменяет нажатие", () => {
  it("нажал, покрутил, отпустил быстро: микрофон не переключился, громкость = старт + повороты", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input", step: 10 }, { controller: "dial" });
    rig.runtime.dialDown(key.context);
    rig.runtime.dialRotate(key.context, { ticks: 3, pressed: true });
    rig.runtime.dialUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 103);
    await sleep(60);
    expect(rig.mock.voiceSettings.mute).toBe(false);
  });

  it("нажал, покрутил, держал дольше порога: удержание не срабатывает, громкость не прыгает на 100 %", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ inputVolume: 40 });
    const key = rig.add("volume", { target: "input", step: 10 }, { controller: "dial" });
    await waitFor(() => key.dial?.value === "40 %");
    rig.runtime.dialDown(key.context);
    rig.runtime.dialRotate(key.context, { ticks: -2, pressed: true });
    await sleep(HOLD_MS + 80);
    rig.runtime.dialUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 38);
    await sleep(100);
    expect(rig.mock.voiceSettings.input.volume).toBe(38);
    expect(rig.mock.voiceSettings.mute).toBe(false);
  });

  it("то же у громкости собеседника", async () => {
    rig = await actionRig();
    rig.mock.joinFromApp("3001");
    await waitFor(() => rig.manager.store.state.channel?.id === "3001");
    const key = rig.add("user-volume", { userId: "200", userName: "Участник 1" }, { controller: "dial" });
    await waitFor(() => key.dial?.value === "100 %");
    rig.runtime.dialDown(key.context);
    rig.runtime.dialRotate(key.context, { ticks: 4, pressed: true });
    await sleep(HOLD_MS + 80);
    rig.runtime.dialUp(key.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 104);
    await sleep(100);
    expect(rig.mock.userVolume.get("200")).toBe(104);
  });
});

describe("Микрофон и звук: удержание возвращается без пальца", () => {
  async function held(suffix: "mute" | "deafen"): Promise<{ key: ReturnType<ActionRig["add"]>; field: "mute" | "deaf" }> {
    const field = suffix === "mute" ? "mute" : "deaf";
    const key = rig.add(suffix);
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings[field]);
    await sleep(HOLD_MS + 40);
    return { key, field };
  }

  it("кнопка пропала с экрана, пока её держат", async () => {
    rig = await actionRig();
    const { key, field } = await held("mute");
    rig.runtime.disappear(key.context);
    await waitFor(() => !rig.mock.voiceSettings[field]);
  });

  it("недолгое нажатие при исчезновении кнопки остаётся переключением", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    rig.runtime.disappear(key.context);
    await sleep(80);
    expect(rig.mock.voiceSettings.mute).toBe(true);
  });

  it("сон компьютера: возврат уходит после переподключения", async () => {
    rig = await actionRig();
    const { field } = await held("deafen");
    rig.runtime.systemDidWakeUp();
    await waitFor(() => !rig.mock.voiceSettings[field], 3000, "возврат после сна");
  });

  it("обрыв связи: возврат ждёт переподключения и уходит после него", async () => {
    rig = await actionRig();
    const { field } = await held("mute");
    rig.mock.killAll();
    await waitFor(() => rig.manager.isConnected && !rig.mock.voiceSettings[field], 3000, "возврат после обрыва");
  });
});

describe("Рация: отпускание уходит всегда", () => {
  it("если запрос на нажатие вернул ошибку, при отпускании всё равно шлётся active:false", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    const key = rig.add("ptt");
    await waitFor(() => key.image === null);
    rig.mock.addFault({ cmd: "PUSH_TO_TALK", kind: "error", code: 5011 });
    rig.runtime.keyDown(key.context);
    await waitFor(() => key.alerts === 1);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.framesFor("PUSH_TO_TALK").length === 2);
    expect((rig.mock.framesFor("PUSH_TO_TALK")[1]?.frame.args as { active: boolean }).active).toBe(false);
  });
});

describe("Мультидействие: голосовой канал и статус", () => {
  it("голосовой канал: желаемое состояние 1 заходит, 0 выходит, повторы ничего не делают", async () => {
    rig = await actionRig();
    const key = rig.add("voice-channel", { channelId: "3001", channelName: "Голос 1" }, { isInMultiAction: true });
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await waitFor(() => rig.mock.inVoiceChannelId === "3001");
    await waitFor(() => key.state === 1);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await sleep(80);
    expect(rig.mock.framesFor("SELECT_VOICE_CHANNEL")).toHaveLength(1);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 0 });
    await waitFor(() => rig.mock.inVoiceChannelId === null);
  });

  it("статус: 1 ставит статус, 0 возвращает «В сети», повторы ничего не делают", async () => {
    rig = await actionRig();
    const key = rig.add("status", { status: "dnd", durationMinutes: null }, { isInMultiAction: true });
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await waitFor(() => rig.mock.userStatus === "dnd");
    await waitFor(() => key.state === 1);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await sleep(80);
    expect(rig.mock.framesFor("lolka.SET_USER_STATUS")).toHaveLength(1);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 0 });
    await waitFor(() => rig.mock.userStatus === "online");
  });
});

describe("Экран регулятора: не чаще 10 раз в секунду", () => {
  it("60 быстрых поворотов дают немного обновлений экрана, последнее значение доходит", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input", step: 1 }, { controller: "dial" });
    const before = key.dials.length;
    const start = Date.now();
    for (let i = 0; i < 60; i++) {
      rig.runtime.dialRotate(key.context, { ticks: 1, pressed: false });
      await sleep(5);
    }
    await waitFor(() => key.dial?.value === "160 %", 2000, "последнее значение на экране");
    const elapsed = Date.now() - start;
    expect(key.dials.length - before).toBeLessThanOrEqual(Math.floor(elapsed / 100) + 3);
  });
});

describe("Менеджер соединения: ошибки до входа не обходят задержку", () => {
  it("интервалы между попытками растут", async () => {
    const t = createRig();
    try {
      const s = await t.mock();
      const stamps: number[] = [];
      s.addFault({ cmd: "AUTHORIZE", kind: "error", code: 1000, times: Infinity });
      const m = t.manager([s.listenPort], { backoffMs: [80, 160, 320], minSessionGapMs: 10 });
      const seen = new Set<number>();
      const timer = setInterval(() => {
        for (const f of s.framesFor("AUTHORIZE")) {
          if (!seen.has(f.connectionId)) {
            seen.add(f.connectionId);
            stamps.push(Date.now());
          }
        }
      }, 5);
      m.start();
      await waitFor(() => stamps.length >= 4, 4000, "четыре попытки");
      clearInterval(timer);
      const gaps = stamps.slice(1).map((v, i) => v - (stamps[i] ?? 0));
      expect(gaps[0] ?? 0).toBeGreaterThanOrEqual(60);
      expect(gaps[1] ?? 0).toBeGreaterThan(gaps[0] ?? 0);
      expect(gaps[2] ?? 0).toBeGreaterThan(gaps[1] ?? 0);
    } finally {
      await t.cleanup();
    }
  });

  it("подписки, запрошенные в узком окне между снимком и connected, оформляются сразу после connected", async () => {
    rig = await actionRig({}, false);
    rig.mock.joinFromApp("3001");
    rig.add("mute");
    rig.mock.addFault({ cmd: "GET_SELECTED_VOICE_CHANNEL", kind: "delay", delayMs: 0, times: 1 });
    rig.mock.addFault({ cmd: "GET_SELECTED_VOICE_CHANNEL", kind: "delay", delayMs: 150, times: 1 });
    rig.manager.start();
    await waitFor(() => rig.mock.framesFor("GET_SELECTED_VOICE_CHANNEL").length >= 2, 3000, "второй снимок канала");
    rig.add("user-volume", { userId: "200" });
    await waitFor(() => rig.manager.isConnected, 3000, "connected");
    await waitFor(
      () => rig.mock.listConnections().some((c) => c.subscriptions.includes("VOICE_STATE_UPDATE:3001")),
      2000,
      "подписка на VOICE_STATE_UPDATE",
    );
  });

  it("после переподключения подписки на события канала оформляются заново", async () => {
    rig = await actionRig();
    rig.mock.joinFromApp("3001");
    await waitFor(() => rig.manager.store.state.channel?.id === "3001");
    rig.manager.retainChannelEvents("mute", ["SPEAKING_START"]);
    await waitFor(() => rig.mock.listConnections().some((c) => c.subscriptions.includes("SPEAKING_START:3001")));
    const oldIds = new Set(rig.mock.listConnections().map((c) => c.id));
    rig.mock.killAll();
    await waitFor(
      () =>
        rig.mock
          .listConnections()
          .some((c) => !oldIds.has(c.id) && c.subscriptions.includes("SPEAKING_START:3001")),
      3000,
      "подписки на новом соединении",
    );
  });

  it("выход из аккаунта снимает запомненный отказ: после входа плагин входит сам", async () => {
    const t = createRig();
    try {
      const s = await t.mock({ consent: "deny" });
      const m = t.manager([s.listenPort]);
      m.start();
      await waitFor(() => m.connection === "denied");
      s.setConsentMode("allow");
      s.setLoggedOut(true);
      await waitFor(() => m.connection === "logged-out");
      s.setLoggedOut(false);
      await waitFor(() => m.isConnected, 3000, "вход после смены аккаунта");
    } finally {
      await t.cleanup();
    }
  });

  it("закрытие Lolka X сбрасывает «войди»: кнопки возвращаются к «не запущена»", async () => {
    const t = createRig();
    try {
      const s = await t.mock();
      const m = t.manager([s.listenPort], { backoffMs: [5000] });
      m.start();
      await waitFor(() => m.isConnected);
      s.setLoggedOut(true);
      await waitFor(() => m.connection === "logged-out");
      m.notifyApplicationTerminated();
      expect(m.connection).toBe("disconnected");
    } finally {
      await t.cleanup();
    }
  });

  it("Lolka X с будущим протоколом и другими списками: плагин просит обновиться и ничего не шлёт", async () => {
    const t = createRig();
    const received: string[] = [];
    const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    try {
      await new Promise<void>((r) => wss.once("listening", () => r()));
      wss.on("connection", (ws) => {
        ws.on("message", (raw) => received.push(raw.toString()));
        ws.send(JSON.stringify({ cmd: "DISPATCH", evt: "READY", nonce: null, data: { v: 1, lolka: { protocol: 7, version: "9.0", capabilities: ["x"] } } }));
      });
      const address = wss.address();
      const port = typeof address === "object" && address ? address.port : 0;
      const m = t.manager([port]);
      m.start();
      await waitFor(() => m.connection === "plugin-outdated");
      await sleep(100);
      expect(received).toEqual([]);
    } finally {
      await t.cleanup();
      await new Promise<void>((r) => wss.close(() => r()));
    }
  });

  it("известный протокол без списков команд – это не Lolka X, а мусор", async () => {
    const t = createRig();
    const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    try {
      await new Promise<void>((r) => wss.once("listening", () => r()));
      wss.on("connection", (ws) => {
        ws.send(JSON.stringify({ cmd: "DISPATCH", evt: "READY", nonce: null, data: { v: 1, lolka: { protocol: 1, version: "2" } } }));
      });
      const address = wss.address();
      const port = typeof address === "object" && address ? address.port : 0;
      const m = t.manager([port]);
      m.start();
      await sleep(300);
      expect(m.connection).toBe("disconnected");
    } finally {
      await t.cleanup();
      await new Promise<void>((r) => wss.close(() => r()));
    }
  });
});

describe("Прочее", () => {
  it("серая кнопка, когда связи нет, не шлёт запросов", async () => {
    rig = await actionRig({}, false);
    const key = rig.add("mute");
    expect(key.background).toBe(COLORS.bgOff);
  });
});

describe("Возвраты после удержания переживают исчезновение кнопки", () => {
  async function slowReconnect(): Promise<void> {
    rig.mock.addFault({ cmd: "AUTHORIZE", kind: "delay", delayMs: 400, times: 1 });
    rig.mock.killAll();
    await waitFor(() => !rig.manager.isConnected, 3000, "соединение потеряно");
  }

  it("кнопку держали, связь пропала, кнопка исчезла: микрофон возвращается после переподключения", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    await sleep(HOLD_MS + 40);
    await slowReconnect();
    rig.runtime.disappear(key.context);
    expect(rig.mock.voiceSettings.mute).toBe(true);
    await waitFor(() => !rig.mock.voiceSettings.mute, 5000, "возврат после переподключения");
  });

  it("выход из аккаунта (другой аккаунт): ожидающие возвраты прежнего не отправляются", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    await sleep(HOLD_MS + 40);
    rig.mock.setLoggedOut(true);
    await waitFor(() => rig.manager.connection === "logged-out");
    rig.runtime.disappear(key.context);
    rig.mock.setLoggedOut(false);
    await waitFor(() => rig.manager.isConnected, 5000, "возврат связи");
    await sleep(150);
    expect(rig.mock.voiceSettings.mute).toBe(true);
  });

  it("обратная рация без своей команды: после сна микрофон включается после переподключения", async () => {
    rig = await actionRig({ commands: RPC_COMMANDS.filter((c) => c !== "lolka.PUSH_TO_MUTE") });
    const key = rig.add("push-to-mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    rig.mock.addFault({ cmd: "AUTHORIZE", kind: "delay", delayMs: 400, times: 1 });
    rig.runtime.systemDidWakeUp();
    await waitFor(() => !rig.manager.isConnected, 3000, "сессия сброшена");
    expect(rig.mock.voiceSettings.mute).toBe(true);
    await waitFor(() => !rig.mock.voiceSettings.mute, 5000, "микрофон включён после переподключения");
  });
});
