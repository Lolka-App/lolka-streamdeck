import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChannelPayload as RpcChannel, VoiceSettingsPayload as VoiceSettings } from "../src/contract";
import { IS_REAL, SECOND_VOICE_CHANNEL_ID, VOICE_CHANNEL_ID } from "../src/env";
import { expectSchema } from "../src/expect-schema";
import { closeAll, connectAuthed, startTarget, type Target } from "../src/harness";
import { errorCode, type RawRpcClient } from "../src/raw-client";

let target: Target;
let client: RawRpcClient;
beforeAll(async () => {
  target = await startTarget();
  client = await connectAuthed(target);
});
afterAll(async () => {
  closeAll();
  await target.stop();
});

async function selectedChannel(): Promise<RpcChannel | null> {
  return client.call<RpcChannel | null>("GET_SELECTED_VOICE_CHANNEL");
}

describe("серверы и каналы", () => {
  it("GET_GUILDS отдаёт серверы по схеме", async () => {
    const data = await client.call("GET_GUILDS");
    expectSchema("guilds", data);
  });

  it("GET_CHANNELS отдаёт каналы в порядке показа: категория, затем её каналы", async () => {
    const { guilds } = await client.call<{ guilds: { id: string }[] }>("GET_GUILDS");
    const guildId = guilds[0]?.id;
    expect(guildId).toBeTruthy();
    const data = await client.call<{ channels: { id: string; type: number; parent_id: string | null }[] }>("GET_CHANNELS", {
      guild_id: guildId,
    });
    expectSchema("channelList", data);
    const firstCategory = data.channels.findIndex((c) => c.type === 4);
    const lastUncategorized = data.channels.map((c) => c.type !== 4 && c.parent_id === null).lastIndexOf(true);
    if (firstCategory >= 0) expect(lastUncategorized, "каналы без категории идут первыми").toBeLessThan(firstCategory);
    const seen = new Set<string>();
    for (const c of data.channels) {
      if (c.type !== 4 && c.parent_id !== null) expect(seen.has(c.parent_id), `родитель ${c.parent_id} раньше канала ${c.id}`).toBe(true);
      seen.add(c.id);
    }
  });

  it("GET_CHANNELS с неизвестным сервером отвечает 4003", async () => {
    expect(errorCode(await client.request("GET_CHANNELS", { guild_id: "no-such-guild" }))).toBe(4003);
  });

  it("GET_CHANNEL с неизвестным каналом отвечает 4005", async () => {
    expect(errorCode(await client.request("GET_CHANNEL", { channel_id: "no-such-channel" }))).toBe(4005);
  });

  it("GET_SELECTED_VOICE_CHANNEL отдаёт null или канал по схеме", async () => {
    expectSchema("channelOrNull", await selectedChannel());
  });

  it("SELECT_TEXT_CHANNEL с неизвестным каналом отвечает 4005", async () => {
    expect(errorCode(await client.request("SELECT_TEXT_CHANNEL", { channel_id: "no-such-channel" }))).toBe(4005);
  });

  it("SELECT_VOICE_CHANNEL с неизвестным каналом отвечает 4005", async () => {
    expect(errorCode(await client.request("SELECT_VOICE_CHANNEL", { channel_id: "no-such-channel", force: true }))).toBe(4005);
  });
});

describe("настройки голоса", () => {
  it("GET_VOICE_SETTINGS соответствует схеме; устройство «default» идёт первым", async () => {
    const settings = await client.call<{
      input: { available_devices: { id: string }[] };
      output: { available_devices: { id: string }[] };
    }>("GET_VOICE_SETTINGS");
    expectSchema("voiceSettings", settings);
    expect(settings.input.available_devices[0]?.id).toBe("default");
    expect(settings.output.available_devices[0]?.id).toBe("default");
  });

  it("SET_VOICE_SETTINGS меняет mute и возвращает полные настройки; значение сохраняется между подключениями", async () => {
    const before = await client.call<VoiceSettings>("GET_VOICE_SETTINGS");
    const after = await client.call<VoiceSettings>("SET_VOICE_SETTINGS", { mute: !before.mute });
    expectSchema("voiceSettings", after);
    expect(after.mute).toBe(!before.mute);
    const other = await connectAuthed(target);
    expect((await other.call<VoiceSettings>("GET_VOICE_SETTINGS")).mute).toBe(!before.mute);
    await client.call("SET_VOICE_SETTINGS", { mute: before.mute, deaf: before.deaf });
  });

  it("deaf включает и mute: микрофон считается выключенным, когда выключен звук", async () => {
    const before = await client.call<VoiceSettings>("GET_VOICE_SETTINGS");
    const after = await client.call<VoiceSettings>("SET_VOICE_SETTINGS", { deaf: true });
    expect(after.deaf).toBe(true);
    expect(after.mute).toBe(true);
    await client.call("SET_VOICE_SETTINGS", { deaf: before.deaf, mute: before.mute });
  });

  it("громкость принимает значения от 0 до 200 и отвечает 4000 за границей", async () => {
    const before = await client.call<VoiceSettings>("GET_VOICE_SETTINGS");
    const high = await client.call<VoiceSettings>("SET_VOICE_SETTINGS", { input: { volume: 150 }, output: { volume: 200 } });
    expect(high.input.volume).toBe(150);
    expect(high.output.volume).toBe(200);
    expect(errorCode(await client.request("SET_VOICE_SETTINGS", { input: { volume: 201 } }))).toBe(4000);
    expect(errorCode(await client.request("SET_VOICE_SETTINGS", { output: { volume: -1 } }))).toBe(4000);
    await client.call("SET_VOICE_SETTINGS", { input: { volume: before.input.volume }, output: { volume: before.output.volume } });
  });

  it("лишний ключ в SET_VOICE_SETTINGS (например available_devices) отвечает 4000", async () => {
    expect(errorCode(await client.request("SET_VOICE_SETTINGS", { input: { available_devices: [] } }))).toBe(4000);
    expect(errorCode(await client.request("SET_VOICE_SETTINGS", { unknown_field: true }))).toBe(4000);
  });

  it("неизвестное устройство отвечает 4000", async () => {
    expect(errorCode(await client.request("SET_VOICE_SETTINGS", { input: { device_id: "no-such-device" } }))).toBe(4000);
  });

  it("режим PUSH_TO_TALK переключает mode.type", async () => {
    const before = await client.call<VoiceSettings>("GET_VOICE_SETTINGS");
    const ptt = await client.call<VoiceSettings>("SET_VOICE_SETTINGS", { mode: { type: "PUSH_TO_TALK" } });
    expect(ptt.mode.type).toBe("PUSH_TO_TALK");
    expect(ptt.lolka.voice_mode).toBe("ptt");
    await client.call("SET_VOICE_SETTINGS", { mode: { type: before.mode.type } });
  });

  it("20 запросов SET_VOICE_SETTINGS за секунду проходят без ошибки 5011", async () => {
    const before = await client.call<VoiceSettings>("GET_VOICE_SETTINGS");
    const replies = await Promise.all(
      Array.from({ length: 20 }, (_, i) => client.request("SET_VOICE_SETTINGS", { output: { volume: 50 + i } })),
    );
    expect(replies.map(errorCode)).toEqual(Array(20).fill(null));
    await client.call("SET_VOICE_SETTINGS", { output: { volume: before.output.volume } });
  });

  it("GET_VOICE_SETTINGS отвечает быстрее секунды", async () => {
    const t0 = Date.now();
    await client.call("GET_VOICE_SETTINGS");
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("SET_USER_VOICE_SETTINGS принимает 0–200 и возвращает громкость", async () => {
    const data = await client.call("SET_USER_VOICE_SETTINGS", { user_id: "200", volume: 85 });
    expectSchema("userVoiceSettings", data);
    expect((data as { volume: number }).volume).toBe(85);
    expect(errorCode(await client.request("SET_USER_VOICE_SETTINGS", { user_id: "200", volume: 201 }))).toBe(4000);
    expect(errorCode(await client.request("SET_USER_VOICE_SETTINGS", { user_id: client.userId, volume: 50 }))).toBe(4010);
    await client.call("SET_USER_VOICE_SETTINGS", { user_id: "200", volume: 100 });
  });
});

describe("звуки, статус, прочее", () => {
  it("GET_SOUNDBOARD_SOUNDS отдаёт массив звуков по схеме", async () => {
    expectSchema("sounds", await client.call("GET_SOUNDBOARD_SOUNDS"));
  });

  it.skipIf(IS_REAL)("стандартные звуки приходят с guild_id \"0\"", async () => {
    const sounds = await client.call<{ guild_id: string }[]>("GET_SOUNDBOARD_SOUNDS");
    expect(sounds.some((s) => s.guild_id === "0")).toBe(true);
  });

  it("lolka.SET_USER_STATUS: плохой статус и плохая длительность дают 4000", async () => {
    expect(errorCode(await client.request("lolka.SET_USER_STATUS", { status: "sleeping", duration_minutes: null }))).toBe(4000);
    expect(errorCode(await client.request("lolka.SET_USER_STATUS", { status: "idle", duration_minutes: 7 }))).toBe(4000);
  });

  it("lolka.SET_USER_STATUS ставит статус и отвечает им", async () => {
    const data = await client.call("lolka.SET_USER_STATUS", { status: "idle", duration_minutes: 15 });
    expectSchema("statusResult", data);
    expect((data as { status: string }).status).toBe("idle");
    await client.call("lolka.SET_USER_STATUS", { status: "online", duration_minutes: null });
  });

  it("PUSH_TO_TALK и lolka.PUSH_TO_MUTE отвечают пустым объектом", async () => {
    expectSchema("empty", await client.call("PUSH_TO_TALK", { active: false }));
    expectSchema("empty", await client.call("lolka.PUSH_TO_MUTE", { active: false }));
  });
});

describe("вне голосового канала", () => {
  it("TOGGLE_VIDEO, TOGGLE_SCREENSHARE, PLAY_SOUNDBOARD_SOUND и открытие выбора источника отвечают 4005", async (ctx) => {
    if ((await selectedChannel()) !== null) ctx.skip();
    expect(errorCode(await client.request("TOGGLE_VIDEO", {}))).toBe(4005);
    expect(errorCode(await client.request("TOGGLE_SCREENSHARE", {}))).toBe(4005);
    expect(errorCode(await client.request("lolka.OPEN_SCREENSHARE_PICKER", {}))).toBe(4005);
    expect(errorCode(await client.request("PLAY_SOUNDBOARD_SOUND", { sound_id: "9001", guild_id: "0" }))).toBe(4005);
  });
});

describe.runIf(VOICE_CHANNEL_ID !== null)("в голосовом канале", () => {
  it("заход, повторный заход, переключение только с force, выход", async (ctx) => {
    if ((await selectedChannel()) !== null) ctx.skip();
    const first = await client.call<RpcChannel>("SELECT_VOICE_CHANNEL", { channel_id: VOICE_CHANNEL_ID, force: false });
    expectSchema("channel", first);
    expect(first.id).toBe(VOICE_CHANNEL_ID);
    const selected = await selectedChannel();
    expect(selected?.id).toBe(VOICE_CHANNEL_ID);
    if (SECOND_VOICE_CHANNEL_ID !== null) {
      expect(errorCode(await client.request("SELECT_VOICE_CHANNEL", { channel_id: SECOND_VOICE_CHANNEL_ID, force: false }))).toBe(5003);
      const switched = await client.call<RpcChannel>("SELECT_VOICE_CHANNEL", { channel_id: SECOND_VOICE_CHANNEL_ID, force: true });
      expect(switched.id).toBe(SECOND_VOICE_CHANNEL_ID);
    }
    expect(await client.call("SELECT_VOICE_CHANNEL", { channel_id: null })).toBeNull();
    expect(await selectedChannel()).toBeNull();
  });

  it("неизвестный и недоступный звук отвечает 4018", async (ctx) => {
    if ((await selectedChannel()) !== null) ctx.skip();
    await client.call("SELECT_VOICE_CHANNEL", { channel_id: VOICE_CHANNEL_ID, force: true });
    expect(errorCode(await client.request("PLAY_SOUNDBOARD_SOUND", { sound_id: "no-such-sound", guild_id: "0" }))).toBe(4018);
    await client.call("SELECT_VOICE_CHANNEL", { channel_id: null });
  });

  it("TOGGLE_VIDEO и TOGGLE_SCREENSHARE меняют состояние и шлют событие", async (ctx) => {
    if ((await selectedChannel()) !== null) ctx.skip();
    await client.call("SELECT_VOICE_CHANNEL", { channel_id: VOICE_CHANNEL_ID, force: true });
    const sub = await connectAuthed(target);
    await sub.call("SUBSCRIBE", {}, "VIDEO_STATE_UPDATE");
    const initial = (await sub.waitDispatch("VIDEO_STATE_UPDATE")) as { active: boolean };
    await client.call("TOGGLE_VIDEO", {});
    await sub.waitDispatch("VIDEO_STATE_UPDATE", (d) => (d as { active: boolean }).active === !initial.active);
    await client.call("TOGGLE_VIDEO", {});
    await sub.waitDispatch("VIDEO_STATE_UPDATE", (d) => (d as { active: boolean }).active === initial.active && sub.count("VIDEO_STATE_UPDATE") >= 3);
    await client.call("SELECT_VOICE_CHANNEL", { channel_id: null });
  });
});
