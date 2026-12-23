import { afterEach, describe, expect, it } from "vitest";
import { COLORS } from "@lolka-streamdeck/core";
import { HOLD_MS, actionRig, sleep, waitFor, type ActionRig } from "./actions-helpers";

let rig: ActionRig;
afterEach(() => rig.cleanup());

describe("Микрофон", () => {
  it("рисует состояние 0 картинкой из манифеста и состояние 1 после выключения в Lolka X", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    expect(key.state).toBe(0);
    expect(key.image).toBeNull();
    rig.mock.changeVoiceSettingsFromApp({ mute: true });
    await waitFor(() => key.state === 1);
    expect(key.image).toBeNull();
  });

  it("зелёный фон, когда сам говоришь", async () => {
    rig = await actionRig();
    rig.mock.joinFromApp("3001");
    await waitFor(() => rig.manager.store.state.channel?.id === "3001");
    const key = rig.add("mute");
    await waitFor(() => rig.mock.listConnections().some((c) => c.subscriptions.includes("SPEAKING_START:3001")));
    rig.mock.setSpeaking("3001", "100", true);
    await waitFor(() => key.background === COLORS.active);
    expect(key.state).toBe(0);
    rig.mock.setSpeaking("3001", "100", false);
    await waitFor(() => key.image === null);
  });

  it("короткое нажатие переключает сразу на нажатие и не возвращает назад", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    rig.runtime.keyUp(key.context);
    await sleep(HOLD_MS + 60);
    expect(rig.mock.voiceSettings.mute).toBe(true);
    expect(key.alerts).toBe(0);
  });

  it("удержание: включается на нажатие и возвращается при отпускании", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    await sleep(HOLD_MS + 40);
    rig.runtime.keyUp(key.context);
    await waitFor(() => !rig.mock.voiceSettings.mute);
  });

  it("удержание при уже выключенном микрофоне включает его обратно", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ mute: true });
    const key = rig.add("mute");
    await waitFor(() => key.state === 1);
    rig.runtime.keyDown(key.context);
    await waitFor(() => !rig.mock.voiceSettings.mute);
    await sleep(HOLD_MS + 40);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
  });

  it("мультидействие: ставит ровно желаемое состояние и не переключает", async () => {
    rig = await actionRig();
    const key = rig.add("mute", {}, { isInMultiAction: true });
    rig.runtime.keyDown(key.context, { isInMultiAction: true });
    await sleep(50);
    expect(rig.mock.voiceSettings.mute).toBe(false);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await waitFor(() => rig.mock.voiceSettings.mute);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await sleep(80);
    expect(rig.mock.voiceSettings.mute).toBe(true);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 0 });
    await waitFor(() => !rig.mock.voiceSettings.mute);
  });

  it("ошибка Lolka X – тревога на кнопке", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.mock.addFault({ cmd: "SET_VOICE_SETTINGS", kind: "error", code: 5011 });
    rig.runtime.keyDown(key.context);
    await waitFor(() => key.alerts === 1);
    rig.runtime.keyUp(key.context);
  });

  it("нет связи: серый значок на чёрном, нажатие – тревога", async () => {
    rig = await actionRig({}, false);
    const key = rig.add("mute");
    expect(key.background).toBe(COLORS.bgOff);
    expect(key.iconColor).toBe(COLORS.muted);
    rig.runtime.keyDown(key.context);
    expect(key.alerts).toBe(1);
    rig.manager.start();
    await rig.connected();
    await waitFor(() => key.image === null);
  });

  it("выход из аккаунта в Lolka X делает кнопку серой, вход возвращает обычную", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.mock.setLoggedOut(true);
    await waitFor(() => key.background === COLORS.bgOff, 3000, "серая кнопка");
    rig.mock.setLoggedOut(false);
    await waitFor(() => rig.manager.isConnected && key.image === null, 3000, "возврат");
  });
});

describe("Звук", () => {
  it("переключает звук; выключенный звук выключает и микрофон", async () => {
    rig = await actionRig();
    const key = rig.add("deafen");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.deaf);
    rig.runtime.keyUp(key.context);
    expect(rig.mock.voiceSettings.mute).toBe(true);
    await waitFor(() => key.state === 1);
  });

  it("удержание возвращает звук при отпускании", async () => {
    rig = await actionRig();
    const key = rig.add("deafen");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.deaf);
    await sleep(HOLD_MS + 40);
    rig.runtime.keyUp(key.context);
    await waitFor(() => !rig.mock.voiceSettings.deaf);
  });
});

describe("Lolka X без нужной команды", () => {
  it("если у Lolka X нет нужной команды, кнопка серая и нажатие – тревога без запроса", async () => {
    const commands = [
      "AUTHORIZE", "AUTHENTICATE", "SUBSCRIBE", "UNSUBSCRIBE", "GET_VOICE_SETTINGS", "SET_VOICE_SETTINGS",
      "GET_SELECTED_VOICE_CHANNEL",
    ];
    rig = await actionRig({ commands });
    const key = rig.add("camera");
    expect(key.background).toBe(COLORS.bgOff);
    rig.runtime.keyUp(key.context);
    expect(key.alerts).toBe(1);
    expect(rig.mock.framesFor("TOGGLE_VIDEO")).toHaveLength(0);
  });
});
