import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IS_REAL, VOICE_CHANNEL_ID } from "../src/env";
import { expectSchema } from "../src/expect-schema";
import { closeAll, connect, connectAuthed, sleep, startTarget, type Target } from "../src/harness";
import { errorCode } from "../src/raw-client";

let target: Target;
beforeAll(async () => {
  target = await startTarget();
});
afterAll(async () => {
  closeAll();
  await target.stop();
});

describe("подписки", () => {
  it("SUBSCRIBE без авторизации отвечает 4006", async () => {
    const client = connect(target);
    await client.ready;
    expect(errorCode(await client.request("SUBSCRIBE", {}, "VOICE_SETTINGS_UPDATE"))).toBe(4006);
  });

  it("события внешнего протокола, которых у плагина нет или которые только для игр, отвечают 4006", async () => {
    const client = await connectAuthed(target);
    for (const evt of ["MESSAGE_CREATE", "GUILD_STATUS", "NOTIFICATION_CREATE", "VOICE_SETTINGS_UPDATE_2", "ACTIVITY_JOIN", "CURRENT_USER_UPDATE", "OVERLAY_UPDATE"]) {
      expect(errorCode(await client.request("SUBSCRIBE", {}, evt)), evt).toBe(4006);
    }
  });

  it("неизвестное событие отвечает 4004", async () => {
    const client = await connectAuthed(target);
    expect(errorCode(await client.request("SUBSCRIBE", {}, "NO_SUCH_EVENT"))).toBe(4004);
  });

  it("события канала без channel_id или с неверным аргументом отвечают 4000", async () => {
    const client = await connectAuthed(target);
    expect(errorCode(await client.request("SUBSCRIBE", {}, "SPEAKING_START"))).toBe(4000);
    expect(errorCode(await client.request("SUBSCRIBE", { channel_id: 5 }, "SPEAKING_START"))).toBe(4000);
    expect(errorCode(await client.request("SUBSCRIBE", { channel_id: "" }, "VOICE_STATE_CREATE"))).toBe(4000);
    expect(errorCode(await client.request("SUBSCRIBE", { channel_id: "1" }, "VOICE_SETTINGS_UPDATE"))).toBe(4000);
  });

  it("неизвестный или недоступный channel_id отвечает 4005", async () => {
    const client = await connectAuthed(target);
    expect(errorCode(await client.request("SUBSCRIBE", { channel_id: "no-such-channel" }, "VOICE_STATE_CREATE"))).toBe(4005);
    expect(errorCode(await client.request("SUBSCRIBE", { channel_id: "no-such-channel" }, "SPEAKING_START"))).toBe(4005);
  });

  it("подписка отвечает {evt}", async () => {
    const client = await connectAuthed(target);
    const data = await client.call("SUBSCRIBE", {}, "VOICE_SETTINGS_UPDATE");
    expect(data).toEqual({ evt: "VOICE_SETTINGS_UPDATE" });
  });

  it("повторная подписка и отписка от несуществующей подписки проходят без ошибки", async () => {
    const client = await connectAuthed(target);
    await client.call("SUBSCRIBE", {}, "VOICE_CHANNEL_SELECT");
    await client.call("SUBSCRIBE", {}, "VOICE_CHANNEL_SELECT");
    expect(await client.call("UNSUBSCRIBE", {}, "VOICE_CHANNEL_SELECT")).toEqual({ evt: "VOICE_CHANNEL_SELECT" });
    expect(await client.call("UNSUBSCRIBE", {}, "VOICE_CHANNEL_SELECT")).toEqual({ evt: "VOICE_CHANNEL_SELECT" });
  });

  it("при подписке сразу приходит текущее состояние для пяти событий", async () => {
    const client = await connectAuthed(target);
    for (const evt of [
      "VOICE_SETTINGS_UPDATE",
      "VIDEO_STATE_UPDATE",
      "SCREENSHARE_STATE_UPDATE",
      "VOICE_CONNECTION_STATUS",
      "lolka.USER_STATUS_UPDATE",
    ]) {
      await client.call("SUBSCRIBE", {}, evt);
    }
    expectSchema("voiceSettings", await client.waitDispatch("VOICE_SETTINGS_UPDATE"));
    expectSchema("activeState", await client.waitDispatch("VIDEO_STATE_UPDATE"));
    expectSchema("screenshareState", await client.waitDispatch("SCREENSHARE_STATE_UPDATE"));
    expectSchema("connectionStatus", await client.waitDispatch("VOICE_CONNECTION_STATUS"));
    expectSchema("statusResult", await client.waitDispatch("lolka.USER_STATUS_UPDATE"));
  });

  it("VOICE_SETTINGS_UPDATE уходит всем подписанным, в том числе другому подключению, и не уходит неподписанным", async () => {
    const actor = await connectAuthed(target);
    const watcher = await connectAuthed(target);
    const silent = await connectAuthed(target);
    await watcher.call("SUBSCRIBE", {}, "VOICE_SETTINGS_UPDATE");
    const before = await actor.call<{ output: { volume: number } }>("GET_VOICE_SETTINGS");
    const target1 = before.output.volume === 77 ? 78 : 77;
    await actor.call("SET_VOICE_SETTINGS", { output: { volume: target1 } });
    const update = (await watcher.waitDispatch("VOICE_SETTINGS_UPDATE", (d) => (d as { output: { volume: number } }).output.volume === target1)) as unknown;
    expectSchema("voiceSettings", update);
    await sleep(200);
    expect(silent.count("VOICE_SETTINGS_UPDATE")).toBe(0);
    await actor.call("SET_VOICE_SETTINGS", { output: { volume: before.output.volume } });
  });

  it("одинаковое состояние подряд не отправляется повторно", async () => {
    const actor = await connectAuthed(target);
    const watcher = await connectAuthed(target);
    await watcher.call("SUBSCRIBE", {}, "VOICE_SETTINGS_UPDATE");
    await watcher.waitDispatch("VOICE_SETTINGS_UPDATE");
    const before = await actor.call<{ output: { volume: number } }>("GET_VOICE_SETTINGS");
    const volume = before.output.volume === 66 ? 67 : 66;
    await actor.call("SET_VOICE_SETTINGS", { output: { volume } });
    await actor.call("SET_VOICE_SETTINGS", { output: { volume } });
    await sleep(200);
    expect(watcher.dispatches.filter((d) => d.evt === "VOICE_SETTINGS_UPDATE" && (d.data as typeof before).output.volume === volume)).toHaveLength(1);
    await actor.call("SET_VOICE_SETTINGS", { output: { volume: before.output.volume } });
  });

  it("без подписки события не приходят", async () => {
    const client = await connectAuthed(target);
    await sleep(100);
    expect(client.dispatches.filter((d) => d.evt !== "READY")).toEqual([]);
  });

  it.runIf(VOICE_CHANNEL_ID !== null)("заход в канал шлёт VOICE_CHANNEL_SELECT и VOICE_CONNECTION_STATUS", async (ctx) => {
    const client = await connectAuthed(target);
    if ((await client.call("GET_SELECTED_VOICE_CHANNEL")) !== null) ctx.skip();
    await client.call("SUBSCRIBE", {}, "VOICE_CHANNEL_SELECT");
    await client.call("SUBSCRIBE", {}, "VOICE_CONNECTION_STATUS");
    await client.call("SELECT_VOICE_CHANNEL", { channel_id: VOICE_CHANNEL_ID, force: true });
    const select = await client.waitDispatch("VOICE_CHANNEL_SELECT", (d) => (d as { channel_id: string | null }).channel_id === VOICE_CHANNEL_ID);
    expectSchema("voiceChannelSelect", select);
    expectSchema("connectionStatus", await client.waitDispatch("VOICE_CONNECTION_STATUS", () => true));
    await client.call("SELECT_VOICE_CHANNEL", { channel_id: null });
    await client.waitDispatch("VOICE_CHANNEL_SELECT", (d) => (d as { channel_id: string | null }).channel_id === null);
  });

  it.skipIf(IS_REAL)("SPEAKING_* и VOICE_STATE_* приходят только подписанным на этот канал", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    const client = await connectAuthed(target);
    await client.call("SUBSCRIBE", { channel_id: "3001" }, "SPEAKING_START");
    await client.call("SUBSCRIBE", { channel_id: "3001" }, "VOICE_STATE_CREATE");
    mock.setSpeaking("3001", "200", true);
    mock.setSpeaking("3002", "200", true);
    expectSchema("speaking", await client.waitDispatch("SPEAKING_START"));
    mock.memberJoin("3001", "201");
    expectSchema("voiceState", await client.waitDispatch("VOICE_STATE_CREATE"));
    await sleep(100);
    expect(client.count("SPEAKING_START")).toBe(1);
  });
});

describe("поведение", () => {
  it.skipIf(IS_REAL)("рация и обратная рация отпускаются при отключении клиента", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    const client = await connectAuthed(target);
    await client.call("SET_VOICE_SETTINGS", { mode: { type: "PUSH_TO_TALK" } });
    await client.call("PUSH_TO_TALK", { active: true });
    expect(mock.isPttHeld).toBe(true);
    client.close();
    await client.closed;
    await sleep(50);
    expect(mock.isPttHeld).toBe(false);

    const other = await connectAuthed(target);
    await other.call("SET_VOICE_SETTINGS", { mode: { type: "VOICE_ACTIVITY" } });
    await other.call("lolka.PUSH_TO_MUTE", { active: true });
    expect(mock.isPushToMuteHeld).toBe(true);
    other.close();
    await other.closed;
    await sleep(50);
    expect(mock.isPushToMuteHeld).toBe(false);
  });
});
