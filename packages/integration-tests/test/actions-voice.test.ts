import { afterEach, describe, expect, it } from "vitest";
import { COLORS, RPC_COMMANDS } from "@lolka-streamdeck/core";
import { HOLD_MS, actionRig, sleep, waitFor, type ActionRig } from "./actions-helpers";

let rig: ActionRig;
afterEach(() => rig.cleanup());

async function inVoice(channelId = "3001"): Promise<void> {
  rig.mock.joinFromApp(channelId);
  await waitFor(() => rig.manager.store.state.channel?.id === channelId, 3000, "канал в состоянии");
}

describe("Рация", () => {
  it("вне режима рации кнопка блёклая, нажатие – тревога без запроса", async () => {
    rig = await actionRig();
    const key = rig.add("ptt");
    expect(key.iconColor).toBe(COLORS.muted);
    rig.runtime.keyDown(key.context);
    expect(key.alerts).toBe(1);
    expect(rig.mock.framesFor("PUSH_TO_TALK")).toHaveLength(0);
  });

  it("в режиме рации: нажата – говорит (зелёная), отпущена – нет", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    const key = rig.add("ptt");
    await waitFor(() => key.image === null);
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.isPttHeld);
    await waitFor(() => key.background === COLORS.active);
    expect(key.state).toBe(1);
    rig.runtime.keyUp(key.context);
    await waitFor(() => !rig.mock.isPttHeld);
    expect(key.state).toBe(0);
  });

  it("исчезновение кнопки с экрана отпускает рацию", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    const key = rig.add("ptt");
    await waitFor(() => key.image === null);
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.isPttHeld);
    rig.runtime.disappear(key.context);
    await waitFor(() => !rig.mock.isPttHeld);
  });

  it("пробуждение компьютера отпускает рацию", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    const key = rig.add("ptt");
    await waitFor(() => key.image === null);
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.isPttHeld);
    rig.runtime.systemDidWakeUp();
    await waitFor(() => !rig.mock.isPttHeld);
    expect(key.state).toBe(0);
  });

  it("обрыв связи отпускает рацию на кнопке", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    const key = rig.add("ptt");
    await waitFor(() => key.image === null);
    rig.runtime.keyDown(key.context);
    await waitFor(() => key.state === 1);
    rig.mock.killAll();
    await waitFor(() => key.states.slice(-3).includes(0));
    expect(rig.mock.isPttHeld).toBe(false);
  });
});

describe("Обратная рация", () => {
  it("своя команда Lolka X: микрофон выключен, пока кнопка нажата", async () => {
    rig = await actionRig();
    const key = rig.add("push-to-mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.isPushToMuteHeld);
    await waitFor(() => key.background === COLORS.danger);
    rig.runtime.keyUp(key.context);
    await waitFor(() => !rig.mock.isPushToMuteHeld);
  });

  it("в режиме рации кнопка блёклая", async () => {
    rig = await actionRig();
    rig.mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    const key = rig.add("push-to-mute");
    await waitFor(() => key.iconColor === COLORS.muted);
    rig.runtime.keyDown(key.context);
    expect(key.alerts).toBe(1);
  });

  it("без своей команды: выключает микрофон и включает обратно, если выключили сами", async () => {
    rig = await actionRig({ commands: RPC_COMMANDS.filter((c) => c !== "lolka.PUSH_TO_MUTE") });
    const key = rig.add("push-to-mute");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.voiceSettings.mute);
    rig.runtime.keyUp(key.context);
    await waitFor(() => !rig.mock.voiceSettings.mute);
  });

  it("без своей команды: если микрофон уже выключен, не трогает его", async () => {
    rig = await actionRig({ commands: RPC_COMMANDS.filter((c) => c !== "lolka.PUSH_TO_MUTE") });
    rig.mock.changeVoiceSettingsFromApp({ mute: true });
    const key = rig.add("push-to-mute");
    await waitFor(() => rig.manager.store.state.voiceSettings?.mute === true);
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await sleep(100);
    expect(rig.mock.voiceSettings.mute).toBe(true);
    expect(rig.mock.framesFor("SET_VOICE_SETTINGS")).toHaveLength(0);
  });
});

describe("Камера", () => {
  it("вне голосового блёклая, нажатие – тревога без запроса", async () => {
    rig = await actionRig();
    const key = rig.add("camera");
    expect(key.iconColor).toBe(COLORS.muted);
    rig.runtime.keyUp(key.context);
    expect(key.alerts).toBe(1);
    expect(rig.mock.framesFor("TOGGLE_VIDEO")).toHaveLength(0);
  });

  it("в голосовом включает и выключает; состояние следует за Lolka X", async () => {
    rig = await actionRig();
    await inVoice();
    const key = rig.add("camera");
    await waitFor(() => key.image === null);
    rig.runtime.keyUp(key.context);
    await waitFor(() => key.state === 1);
    rig.runtime.keyUp(key.context);
    await waitFor(() => key.state === 0);
    rig.mock.setVideoFromApp(true);
    await waitFor(() => key.state === 1);
  });

  it("мультидействие: не переключает, если уже в нужном состоянии", async () => {
    rig = await actionRig();
    await inVoice();
    const key = rig.add("camera");
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await waitFor(() => rig.mock.video);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 1 });
    await sleep(80);
    expect(rig.mock.video).toBe(true);
    rig.runtime.keyUp(key.context, { isInMultiAction: true, userDesiredState: 0 });
    await waitFor(() => !rig.mock.video);
  });
});

describe("Трансляция", () => {
  it("короткое нажатие включает и выключает", async () => {
    rig = await actionRig();
    await inVoice();
    const key = rig.add("screenshare");
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.screenshare);
    await waitFor(() => key.state === 1);
    expect(rig.mock.screensharePickerOpened).toBe(0);
  });

  it("удержание открывает выбор источника и не переключает трансляцию", async () => {
    rig = await actionRig();
    await inVoice();
    const key = rig.add("screenshare");
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.screensharePickerOpened === 1, HOLD_MS + 1000);
    rig.runtime.keyUp(key.context);
    await sleep(80);
    expect(rig.mock.screenshare).toBe(false);
  });

  it("вне голосового блёклая", async () => {
    rig = await actionRig();
    const key = rig.add("screenshare");
    rig.runtime.keyDown(key.context);
    expect(key.alerts).toBe(1);
  });
});

describe("Выйти из голосового", () => {
  it("в голосовом выходит, вне голосового блёклая", async () => {
    rig = await actionRig();
    const key = rig.add("leave");
    expect(key.iconColor).toBe(COLORS.muted);
    rig.runtime.keyUp(key.context);
    expect(key.alerts).toBe(1);
    await inVoice();
    await waitFor(() => key.image === null);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.inVoiceChannelId === null);
  });
});

describe("Голосовой канал", () => {
  it("без выбранного канала нажатие – тревога", async () => {
    rig = await actionRig();
    const key = rig.add("voice-channel");
    rig.runtime.keyDown(key.context);
    expect(key.alerts).toBe(1);
  });

  it("нажатие заходит, повторное выходит; зелёный, пока в канале; подпись – название", async () => {
    rig = await actionRig();
    const key = rig.add("voice-channel", { channelId: "3001", channelName: "Голос 1" });
    expect(key.image).toContain("Голос 1");
    expect(key.background).toBe(COLORS.bgDefault);
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.inVoiceChannelId === "3001");
    await waitFor(() => key.background === COLORS.active && key.state === 1);
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.inVoiceChannelId === null);
  });

  it("жёлтый, пока идёт подключение", async () => {
    rig = await actionRig({ connectDelayMs: 600 });
    const key = rig.add("voice-channel", { channelId: "3001", channelName: "Голос 1" });
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await waitFor(() => key.background === COLORS.connecting, 3000, "жёлтый");
    await waitFor(() => key.background === COLORS.active, 3000, "зелёный");
  });

  it("из другого канала переключает без вопросов (force)", async () => {
    rig = await actionRig();
    await inVoice("3002");
    const key = rig.add("voice-channel", { channelId: "3001", channelName: "Голос 1" });
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.inVoiceChannelId === "3001");
    expect(key.alerts).toBe(0);
  });

  it("удержание заходит и открывает канал в окне Lolka X", async () => {
    rig = await actionRig();
    const key = rig.add("voice-channel", { channelId: "3001", channelName: "Голос 1" });
    rig.runtime.keyDown(key.context);
    await waitFor(() => rig.mock.inVoiceChannelId === "3001" && rig.mock.lastNavigate, HOLD_MS + 1000);
    rig.runtime.keyUp(key.context);
    await sleep(80);
    expect(rig.mock.inVoiceChannelId).toBe("3001");
  });

  it("канал без права входа: тревога", async () => {
    rig = await actionRig();
    const key = rig.add("voice-channel", { channelId: "3004", channelName: "Голос 3" });
    rig.runtime.keyDown(key.context);
    rig.runtime.keyUp(key.context);
    await waitFor(() => key.alerts === 1);
  });
});

describe("Текстовый канал", () => {
  it("открывает канал; у объявлений значок мегафона", async () => {
    rig = await actionRig();
    const key = rig.add("text-channel", { channelId: "2001", channelName: "тест-1", channelType: 0 });
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.lastTextChannelId === "2001");
    const news = rig.add("text-channel", { channelId: "2002", channelName: "тест-2", channelType: 5 });
    expect(news.image).toContain("<path");
    expect(news.image).toContain("тест-2");
    rig.runtime.keyUp(news.context);
    await waitFor(() => rig.mock.lastTextChannelId === "2002");
  });

  it("без выбранного канала нажатие – тревога", async () => {
    rig = await actionRig();
    const key = rig.add("text-channel");
    rig.runtime.keyUp(key.context);
    expect(key.alerts).toBe(1);
  });
});

describe("Звуковая панель", () => {
  it("вне голосового блёклая; в голосовом проигрывает звук", async () => {
    rig = await actionRig();
    const key = rig.add("soundboard", { soundId: "9001", guildId: "0", soundName: "Звук 1" });
    expect(key.iconColor).toBe(COLORS.muted);
    rig.runtime.keyUp(key.context);
    expect(key.alerts).toBe(1);
    await inVoice();
    await waitFor(() => key.iconColor === COLORS.icon);
    rig.runtime.keyUp(key.context);
    await waitFor(() => rig.mock.lastSoundPlayed?.sound_id === "9001");
    expect(key.image).toContain("Звук 1");
  });

  it("ограничение частоты 5011 – тревога", async () => {
    rig = await actionRig();
    await inVoice();
    const key = rig.add("soundboard", { soundId: "9001", guildId: "0", soundName: "А" });
    rig.mock.addFault({ cmd: "PLAY_SOUNDBOARD_SOUND", kind: "error", code: 5011 });
    rig.runtime.keyUp(key.context);
    await waitFor(() => key.alerts === 1);
  });
});
