import { afterEach, describe, expect, it } from "vitest";
import { ACTIONS, ACTION_FACTORIES, ACTION_SUFFIXES, COLORS, STATIC_STATE_VIEWS, parseActionSuffix, viewTexts } from "@lolka-streamdeck/core";
import { actionRig, sleep, waitFor, type ActionRig } from "./actions-helpers";

let rig: ActionRig;
afterEach(() => rig.cleanup());

describe("Статус", () => {
  it("нажатие ставит статус на заданное время; цвет следует за текущим статусом", async () => {
    rig = await actionRig();
    const key = rig.add("status", { status: "dnd", durationMinutes: 60 });
    expect(key.state).toBe(0);
    expect(key.iconColor).not.toBe(COLORS.status.dnd);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.userStatus === "dnd");
    expect(rig.mock.lastStatusDuration).toBe(60);
    await waitFor(() => key.state === 1);
    await waitFor(() => key.iconColor === COLORS.status.dnd);
    expect(key.background).toBe(COLORS.bgStatus);
  });

  it("повторное нажатие с галочкой возвращает «В сети»", async () => {
    rig = await actionRig();
    const key = rig.add("status", { status: "idle", durationMinutes: null, toggleBack: true });
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.userStatus === "idle");
    await waitFor(() => key.state === 1);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.userStatus === "online");
  });

  it("без галочки повторное нажатие ставит тот же статус снова", async () => {
    rig = await actionRig();
    const key = rig.add("status", { status: "idle", durationMinutes: 15 });
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.userStatus === "idle");
    await waitFor(() => key.state === 1);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.framesFor("lolka.SET_USER_STATUS").length === 2);
    expect(rig.mock.userStatus).toBe("idle");
  });

  it("«В сети» по умолчанию: залитый круг, картинки из манифеста", async () => {
    rig = await actionRig();
    const key = rig.add("status");
    expect(key.image).toBeNull();
    rig.mock.setStatusFromApp("idle");
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.userStatus === "online");
    await waitFor(() => key.state === 1);
  });

  it("изменение статуса из Lolka X обновляет кнопку", async () => {
    rig = await actionRig();
    const key = rig.add("status", { status: "invisible" });
    rig.mock.setStatusFromApp("invisible");
    await waitFor(() => key.state === 1);
  });
});

describe("Устройство звука", () => {
  it("активное устройство зелёное, нажатие на другое переключает, на активное – showOk", async () => {
    rig = await actionRig();
    const active = rig.add("audio-device", { kind: "input", deviceId: "default", deviceName: "По умолчанию" });
    const other = rig.add("audio-device", { kind: "input", deviceId: "mic-usb", deviceName: "USB-микрофон" });
    expect(active.state).toBe(1);
    expect(active.background).toBe(COLORS.active);
    expect(other.state).toBe(0);
    rig.runtime.keyUp(active.context);
    expect(active.oks).toBe(1);
    expect(rig.mock.framesFor("SET_VOICE_SETTINGS")).toHaveLength(0);
    rig.runtime.keyUp(other.context);
    await waitFor(() => rig.mock.voiceSettings.input.device_id === "mic-usb");
    await waitFor(() => other.state === 1 && active.state === 0);
  });

  it("устройство вывода и пропавшее устройство", async () => {
    rig = await actionRig();
    const out = rig.add("audio-device", { kind: "output", deviceId: "out-headset", deviceName: "Гарнитура" });
    rig.runtime.keyUp(out.context);
    await waitFor(() => rig.mock.voiceSettings.output.device_id === "out-headset");
    const gone = rig.add("audio-device", { kind: "output", deviceId: "removed", deviceName: "Ушло" });
    expect(gone.iconColor).toBe(COLORS.muted);
    rig.runtime.keyUp(gone.context);
    expect(gone.alerts).toBe(1);
  });
});

describe("Режим голоса", () => {
  it("переключает рацию и по голосу; из «всегда включён» – в рацию", async () => {
    rig = await actionRig();
    const key = rig.add("voice-mode");
    expect(key.state).toBe(0);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.lolka.voice_mode === "ptt");
    await waitFor(() => key.state === 1);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.lolka.voice_mode === "voice_activation");
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "always_on" });
    await waitFor(() => rig.manager.store.state.voiceSettings?.lolka.voice_mode === "always_on");
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.lolka.voice_mode === "ptt");
  });

  it("мультидействие ставит желаемый режим", async () => {
    rig = await actionRig();
    const key = rig.add("voice-mode");
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await waitFor(() => rig.mock.voiceSettings.lolka.voice_mode === "ptt");
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await sleep(60);
    expect(rig.mock.framesFor("SET_VOICE_SETTINGS")).toHaveLength(1);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 0 });
    await waitFor(() => rig.mock.voiceSettings.lolka.voice_mode === "voice_activation");
  });
});

describe("Громкость: кнопка", () => {
  it("«Поставить» задаёт значение, «Прибавить» и «Убавить» шагают и не выходят за 0 и 200", async () => {
    rig = await actionRig();
    const set = rig.add("volume", { target: "input", keyAction: "set", value: 150 });
    rig.runtime.keyUp(set.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 150);
    const up = rig.add("volume", { target: "input", keyAction: "up", step: 10 });
    rig.runtime.keyUp(up.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 160);
    rig.mock.changeVoiceSettingsFromApp({ inputVolume: 195 });
    await waitFor(() => rig.manager.store.state.voiceSettings?.input.volume === 195);
    await sleep(350);
    rig.runtime.keyUp(up.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 200);
    const down = rig.add("volume", { target: "input", keyAction: "down", step: 300 });
    await sleep(120);
    rig.runtime.keyUp(down.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 0);
  });

  it("подпись – громкость; звук выключен – красная кнопка", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "output", keyAction: "set", value: 100 });
    rig.mock.changeVoiceSettingsFromApp({ outputVolume: 120 });
    await waitFor(() => key.image?.includes("120 %") === true);
    rig.mock.changeVoiceSettingsFromApp({ deaf: true });
    await waitFor(() => key.background === COLORS.danger);
    expect(key.state).toBe(1);
  });
});

describe("Громкость: регулятор", () => {
  it("поворот меняет значение шагом, нажатый поворот – шагом 1; экран показывает значение сразу", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input", step: 10 }, { controller: "dial" });
    expect(key.dial?.value).toBe("100 %");
    rig.runtime.dialRotate(key.context, { ticks: 2, pressed: false });
    await waitFor(() => key.dial?.value === "120 %", 500, "экран с новым значением");
    expect(key.dial?.ratio).toBe(0.6);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 120);
    await sleep(70);
    rig.runtime.dialRotate(key.context, { ticks: -3, pressed: true });
    await waitFor(() => rig.mock.voiceSettings.input.volume === 117);
  });

  it("много быстрых поворотов сливаются: не больше 20 запросов в секунду, в конце – последнее значение", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "output", step: 1 }, { controller: "dial" });
    const start = Date.now();
    for (let i = 0; i < 60; i++) {
      rig.runtime.dialRotate(key.context, { ticks: 1, pressed: false });
      await sleep(5);
    }
    const elapsed = Date.now() - start;
    await waitFor(() => rig.mock.voiceSettings.output.volume === 160, 2000, "итоговое значение");
    const sent = rig.mock.framesFor("SET_VOICE_SETTINGS").length;
    expect(sent).toBeLessThanOrEqual(Math.floor(elapsed / 50) + 2);
    expect(sent).toBeGreaterThan(1);
  });

  it("пока крутишь, чужие ответы не сбивают значение на экране", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input", step: 10 }, { controller: "dial" });
    rig.runtime.dialRotate(key.context, { ticks: 1, pressed: false });
    await waitFor(() => rig.mock.voiceSettings.input.volume === 110);
    await waitFor(() => key.dial?.value === "110 %", 500, "экран с новым значением");
    rig.mock.changeVoiceSettingsFromApp({ inputVolume: 40 });
    await waitFor(() => rig.manager.store.state.voiceSettings?.input.volume === 40);
    expect(key.dial?.value).toBe("110 %");
  });

  it("после окна отклика экран показывает то, что в Lolka X", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input", step: 10 }, { controller: "dial" });
    rig.runtime.dialRotate(key.context, { ticks: 1, pressed: false });
    await waitFor(() => rig.mock.voiceSettings.input.volume === 110);
    rig.mock.changeVoiceSettingsFromApp({ inputVolume: 40 });
    await waitFor(() => key.dial?.value === "40 %", 1500, "значение из Lolka X");
  });

  it("нажатие выключает микрофон, ещё раз – включает; экран «Выкл.» и красный", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input" }, { controller: "dial" });
    rig.runtime.dialDown(key.context);
    rig.runtime.dialUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    await waitFor(() => key.dial?.value === viewTexts.off);
    expect(key.dial?.color).toBe(COLORS.danger);
    expect(key.dial?.icon).toBe("mic-off");
    rig.runtime.dialDown(key.context);
    rig.runtime.dialUp(key.context);
    await waitFor(() => !rig.mock.voiceSettings.mute);
  });

  it("у звука нажатие выключает звук (deaf)", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "output" }, { controller: "dial" });
    rig.runtime.touchTap(key.context, { hold: false });
    await waitFor(() => rig.mock.voiceSettings.deaf);
    await waitFor(() => key.dial?.icon === "headphone-off");
  });

  it("удержание нажатия или долгое касание ставит 100 %", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ inputVolume: 30 });
    const key = rig.add("volume", { target: "input" }, { controller: "dial" });
    await waitFor(() => key.dial?.value === "30 %");
    rig.runtime.dialDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.input.volume === 100, 1500);
    rig.runtime.dialUp(key.context);
    await sleep(60);
    expect(rig.mock.voiceSettings.mute).toBe(false);
    rig.mock.changeVoiceSettingsFromApp({ inputVolume: 10 });
    await waitFor(() => key.dial?.value === "10 %", 1500);
    rig.runtime.touchTap(key.context, { hold: true });
    await waitFor(() => rig.mock.voiceSettings.input.volume === 100);
  });

  it("без связи экран серый, поворот – тревога", async () => {
    rig = await actionRig({}, false);
    const key = rig.add("volume", { target: "input" }, { controller: "dial" });
    expect(key.dial?.color).toBe(COLORS.muted);
    rig.runtime.dialRotate(key.context, { ticks: 1, pressed: false });
    expect(key.alerts).toBe(1);
  });

  it("действие `volume-knob` у Stream Dock – тот же регулятор", async () => {
    rig = await actionRig();
    const key = rig.add("volume-knob", { target: "input" });
    expect(key.dial?.title).toBe(viewTexts.microphone);
  });
});

describe("Громкость собеседника", () => {
  async function inChannel(): Promise<void> {
    rig.mock.joinFromApp("3001");
    await waitFor(() => rig.manager.store.state.channel?.id === "3001");
  }

  it("если собеседника нет в канале, кнопка блёклая с подписью", async () => {
    rig = await actionRig();
    const key = rig.add("user-volume", { userId: "200", userName: "Участник 1" });
    expect(key.iconColor).toBe(COLORS.muted);
    expect(key.image).toContain(viewTexts.notInChannel);
    rig.runtime.keyUp(key.context);
    expect(key.alerts).toBe(1);
    const dial = rig.add("user-volume", { userId: "200", userName: "Участник 1" }, { controller: "dial" });
    expect(dial.dial?.value).toBe(viewTexts.notInChannel);
  });

  it("регулятор крутит громкость собеседника, зелёная полоса, пока он говорит", async () => {
    rig = await actionRig();
    await inChannel();
    const dial = rig.add("user-volume", { userId: "200", userName: "Участник 1", step: 5 }, { controller: "dial" });
    await waitFor(() => dial.dial?.value === "100 %");
    rig.runtime.dialRotate(dial.context, { ticks: -3, pressed: false });
    await waitFor(() => dial.dial?.value === "85 %", 500, "экран с новым значением");
    await waitFor(() => rig.mock.userVolume.get("200") === 85);
    await waitFor(() => rig.mock.listConnections().some((c) => c.subscriptions.includes("SPEAKING_START:3001")));
    rig.mock.setSpeaking("3001", "200", true);
    await waitFor(() => dial.dial?.color === COLORS.active);
    rig.mock.setSpeaking("3001", "200", false);
    await waitFor(() => dial.dial?.color === COLORS.icon);
  });

  it("нажатие: 0 и обратно к прежнему значению; удержание – 100 %", async () => {
    rig = await actionRig();
    await inChannel();
    const dial = rig.add("user-volume", { userId: "200", userName: "Участник 1" }, { controller: "dial" });
    await waitFor(() => dial.dial?.value === "100 %");
    rig.runtime.dialRotate(dial.context, { ticks: -4, pressed: false });
    await waitFor(() => rig.mock.userVolume.get("200") === 80);
    await sleep(350);
    rig.runtime.dialDown(dial.context);
    rig.runtime.dialUp(dial.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 0);
    await sleep(350);
    rig.runtime.dialDown(dial.context);
    rig.runtime.dialUp(dial.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 80);
    await sleep(350);
    rig.runtime.dialDown(dial.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 100, 1500);
    rig.runtime.dialUp(dial.context);
  });

  it("кнопка: режимы «поставить», «прибавить», «выключить»", async () => {
    rig = await actionRig();
    await inChannel();
    const mute = rig.add("user-volume", { userId: "200", keyAction: "mute" });
    await waitFor(() => mute.image?.includes("100 %") === true);
    rig.runtime.keyUp(mute.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 0);
    await sleep(350);
    rig.runtime.keyUp(mute.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 100);
    await sleep(350);
    const set = rig.add("user-volume", { userId: "200", keyAction: "set", value: 50 });
    rig.runtime.keyUp(set.context);
    await waitFor(() => rig.mock.userVolume.get("200") === 50);
  });

  it("зелёный фон кнопки, пока собеседник говорит", async () => {
    rig = await actionRig();
    await inChannel();
    const key = rig.add("user-volume", { userId: "200" });
    await waitFor(() => rig.mock.listConnections().some((c) => c.subscriptions.includes("SPEAKING_START:3001")));
    rig.mock.setSpeaking("3001", "200", true);
    await waitFor(() => key.background === COLORS.active);
  });
});

describe("Таблица действий", () => {
  it("у каждого суффикса есть запись, фабрика и картинки состояний", () => {
    expect(ACTIONS.map((a) => a.suffix).sort()).toEqual([...ACTION_SUFFIXES].sort());
    for (const action of ACTIONS) {
      expect(ACTION_FACTORIES[action.suffix], action.suffix).toBeDefined();
      for (let i = 0; i < action.states; i++) expect(STATIC_STATE_VIEWS[`${action.suffix}-${i}`], `${action.suffix}-${i}`).toBeDefined();
    }
  });

  it("все картинки состояний принадлежат действиям из таблицы", () => {
    const expected = new Set(ACTIONS.flatMap((a) => Array.from({ length: a.states }, (_, i) => `${a.suffix}-${i}`)));
    expect(new Set(Object.keys(STATIC_STATE_VIEWS))).toEqual(expected);
  });

  it("рация и обратная рация не ставятся в мультидействие", () => {
    expect(ACTIONS.filter((a) => !a.multiAction).map((a) => a.suffix)).toEqual(["ptt", "push-to-mute"]);
  });

  it("регуляторы есть у громкости и громкости собеседника", () => {
    expect(ACTIONS.filter((a) => a.controllers === "both").map((a) => a.suffix)).toEqual(["volume", "user-volume"]);
  });

  it("суффикс `-knob` разбирается, лишнее отвергается", () => {
    expect(parseActionSuffix("volume-knob")).toEqual({ suffix: "volume", knob: true });
    expect(parseActionSuffix("mute")).toEqual({ suffix: "mute", knob: false });
    expect(parseActionSuffix("nope")).toBeNull();
  });
});
