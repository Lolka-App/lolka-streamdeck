import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FakeHost } from "@lolka-streamdeck/fake-host";
import type { MockRpcServer } from "@lolka-streamdeck/mock-rpc";
import ports from "../../../tools/e2e-ports.json";
import { startMockOnPort } from "./mock-helper";
import { connectPi } from "./pi-helper";

const PORT = ports.elgato;
const FOLDER = join(fileURLToPath(new URL("../../..", import.meta.url)), `dist-e2e/p${PORT}/elgato/app.lolka.streamdeck.sdPlugin`);
const PREFIX = "app.lolka.streamdeck";

let mock: MockRpcServer;
let host: FakeHost;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const images = (context: string): string[] =>
  host.forContext(context, "setImage").map((m) => String((m.payload as { image?: string }).image ?? ""));
const lastImage = (context: string): string | undefined => images(context).at(-1);
const states = (context: string): number[] => host.forContext(context, "setState").map((m) => (m.payload as { state: number }).state);

async function waitFor(condition: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error(`не дождались: ${what}`);
    await wait(10);
  }
}

beforeAll(async () => {
  mock = await startMockOnPort(PORT);
  host = await FakeHost.start("elgato");
  await host.launch({ entry: join(FOLDER, "bin/plugin.js"), cwd: FOLDER, pluginUuid: PREFIX });
});

afterAll(async () => {
  await host.stop();
  await mock.close();
});

describe("Stream Deck: собранный плагин", () => {
  it("регистрируется в приложении", () => {
    expect(host.messages.find((m) => m.event === "registerPlugin")?.uuid).toBe(PREFIX);
  });

  it("кнопка «Микрофон» после подключения к Lolka X показывает состояние 0", async () => {
    host.willAppear(PREFIX, "mute", "ctx-mute");
    await waitFor(() => states("ctx-mute").length > 0, "setState");
    await waitFor(() => mock.listConnections().some((c) => c.authenticated), "вход плагина в Lolka X");
    await waitFor(() => images("ctx-mute").length > 0 && lastImage("ctx-mute") === "", "кнопка на связи");
    expect(states("ctx-mute").at(-1)).toBe(0);
  });

  it("нажатие выключает микрофон в Lolka X и кнопка уходит в состояние 1", async () => {
    host.keyDown(PREFIX, "mute", "ctx-mute");
    await waitFor(() => mock.voiceSettings.mute, "mute в Lolka X");
    host.keyUp(PREFIX, "mute", "ctx-mute");
    await waitFor(() => states("ctx-mute").at(-1) === 1, "состояние 1");
    mock.changeVoiceSettingsFromApp({ mute: false });
    await waitFor(() => states("ctx-mute").at(-1) === 0, "состояние 0");
  });

  it("мультидействие: ставит желаемое состояние из keyUp", async () => {
    host.willAppear(PREFIX, "deafen", "ctx-deaf", { multi: true });
    host.keyUp(PREFIX, "deafen", "ctx-deaf", { isInMultiAction: true, userDesiredState: 1 });
    await waitFor(() => mock.voiceSettings.deaf, "deaf в Lolka X");
    host.keyUp(PREFIX, "deafen", "ctx-deaf", { isInMultiAction: true, userDesiredState: 0 });
    await waitFor(() => !mock.voiceSettings.deaf, "deaf выключен");
  });

  it("регулятор «Громкость»: экран в раскладке, поворот меняет громкость", async () => {
    host.willAppear(PREFIX, "volume", "ctx-vol", { dial: true, settings: { target: "output", step: 10 } });
    await waitFor(() => host.forContext("ctx-vol", "setFeedback").length > 0, "setFeedback");
    const feedback = host.forContext("ctx-vol", "setFeedback").at(-1)?.payload as Record<string, unknown>;
    expect(feedback.title).toBe("Звук");
    host.dialRotate(PREFIX, "volume", "ctx-vol", 2);
    await waitFor(() => mock.voiceSettings.output.volume === 120, "громкость 120");
    await waitFor(() => (host.forContext("ctx-vol", "setFeedback").at(-1)?.payload as Record<string, unknown>).value === "120 %", "экран 120 %");
  });

  it("вне голосового канала камера серая, в голосовом – включается", async () => {
    host.willAppear(PREFIX, "camera", "ctx-cam");
    await waitFor(() => images("ctx-cam").length > 0, "картинка камеры");
    expect(lastImage("ctx-cam")).toContain("#72767d");
    host.keyUp(PREFIX, "camera", "ctx-cam");
    await waitFor(() => host.forContext("ctx-cam", "showAlert").length === 1, "тревога");
    mock.joinFromApp("3001");
    await waitFor(() => lastImage("ctx-cam") === undefined || lastImage("ctx-cam") === "" || !String(lastImage("ctx-cam")).includes("#72767d"), "камера доступна");
    host.keyUp(PREFIX, "camera", "ctx-cam");
    await waitFor(() => mock.video, "камера включена");
    mock.leaveFromApp();
  });

  it("рация отпускается, когда кнопка исчезает с экрана", async () => {
    mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    host.willAppear(PREFIX, "ptt", "ctx-ptt");
    await waitFor(() => states("ctx-ptt").length > 0, "рация на экране");
    await wait(100);
    host.keyDown(PREFIX, "ptt", "ctx-ptt");
    await waitFor(() => mock.isPttHeld, "рация нажата");
    host.willDisappear(PREFIX, "ptt", "ctx-ptt");
    await waitFor(() => !mock.isPttHeld, "рация отпущена");
    mock.changeVoiceSettingsFromApp({ voiceMode: "voice_activation" });
  });

  it("обрыв Lolka X делает кнопки серыми, а возвращение – обычными", async () => {
    host.willAppear(PREFIX, "voice-mode", "ctx-mode");
    await waitFor(() => states("ctx-mode").length > 0, "режим на экране");
    const before = host.forContext("ctx-mode").length;
    mock.setLoggedOut(true);
    await waitFor(() => host.forContext("ctx-mode").length > before && String(lastImage("ctx-mode")).includes("#121212"), "серая кнопка");
    mock.setLoggedOut(false);
    await waitFor(() => mock.listConnections().some((c) => c.authenticated), "возврат плагина", 8000);
  });

  it("сон компьютера: плагин входит в Lolka X заново", async () => {
    const connectionsBefore = mock.framesFor("AUTHORIZE").length;
    host.systemDidWakeUp();
    await waitFor(() => mock.framesFor("AUTHORIZE").length > connectionsBefore, "новый вход после сна", 8000);
  });

  it("запуск Lolka X приводит к подключению", async () => {
    host.applicationDidLaunch("app.lolka.desktop.qt");
    await wait(100);
    expect(mock.listConnections().length).toBeGreaterThan(0);
  });
});

describe("Stream Deck: инспектор свойств (настоящий клиент инспектора)", () => {
  let pi: ReturnType<typeof connectPi>;
  const replies = (): Array<Record<string, unknown>> => pi.messages;
  const listOf = (kind: string): Record<string, unknown> | undefined => replies().find((m) => m.list === kind);

  beforeAll(async () => {
    host.willAppear(PREFIX, "voice-channel", "ctx-pi", { settings: { guildId: "1000" } });
    pi = connectPi(host, PREFIX, "voice-channel", "ctx-pi", { settings: { guildId: "1000" } });
  });

  it("сообщения инспектора, отправленные до открытия сокета, доходят: статус приходит сам", async () => {
    pi.client.sendToPlugin({ t: "status" });
    await waitFor(() => replies().some((m) => m.t === "status"), "статус");
    expect(replies().find((m) => m.t === "status")).toMatchObject({ state: "connected", text: "Подключено к Lolka X" });
    expect(host.rejected).toEqual([]);
  });

  it("списки серверов и каналов приходят из Lolka X", async () => {
    pi.client.sendToPlugin({ t: "list", list: "guilds" });
    await waitFor(() => listOf("guilds") !== undefined, "серверы");
    expect((listOf("guilds")?.items as Array<{ id: string }>).map((g) => g.id)).toContain("1000");
    pi.client.sendToPlugin({ t: "list", list: "channels", guildId: "1000", kind: "voice" });
    await waitFor(() => listOf("channels") !== undefined, "каналы");
    const items = listOf("channels")?.items as Array<{ id: string; group?: string }>;
    expect(items.map((c) => c.id)).toEqual(["3001", "3002", "3003", "3004"]);
    expect(items[0]?.group).toBe("Голосовые");
  });

  it("список звуков идёт по серверам, стандартные первыми", async () => {
    pi.client.sendToPlugin({ t: "list", list: "sounds" });
    await waitFor(() => listOf("sounds") !== undefined, "звуки");
    expect((listOf("sounds")?.items as Array<{ group: string }>)[0]?.group).toBe("Стандартные");
  });

  it("настройки, сохранённые инспектором, доходят до плагина и рисуются на кнопке", async () => {
    pi.client.save({ guildId: "1000", channelId: "3001", channelName: "Голос 1" });
    await waitFor(() => String(lastImage("ctx-pi") ?? "").includes("%D0%93%D0%BE%D0%BB") || String(lastImage("ctx-pi") ?? "").includes("Голос 1"), "подпись канала");
    expect(host.settingsOf("ctx-pi")).toMatchObject({ channelId: "3001" });
  });

  it("устройства берутся из настроек голоса, собеседники – из текущего канала", async () => {
    pi.client.sendToPlugin({ t: "list", list: "devices", target: "output" });
    await waitFor(() => listOf("devices") !== undefined, "устройства");
    mock.joinFromApp("3001");
    await waitFor(() => mock.inVoiceChannelId === "3001", "вход в канал");
    await wait(150);
    pi.client.sendToPlugin({ t: "list", list: "users" });
    await waitFor(() => listOf("users") !== undefined, "собеседники");
    expect((listOf("users")?.items as Array<{ id: string }>).map((u) => u.id).sort()).toEqual(["200", "201"]);
    mock.leaveFromApp();
  });

  it("«Попробовать снова» после отказа: новый AUTHORIZE с prompt, статус снова «подключено»", async () => {
    mock.setConsentMode("deny");
    mock.revokeConsent("1001");
    await waitFor(() => replies().some((m) => m.state === "denied"), "статус denied", 8000);
    mock.setConsentMode("allow");
    mock.forgetConsent("1001");
    const before = replies().length;
    pi.client.sendToPlugin({ t: "retryAuth" });
    await waitFor(() => mock.framesFor("AUTHORIZE").some((f) => (f.frame.args as { prompt?: string }).prompt === "consent"), "AUTHORIZE с prompt", 8000);
    await waitFor(() => replies().slice(before).some((m) => m.state === "connected"), "статус connected", 8000);
  });
});
