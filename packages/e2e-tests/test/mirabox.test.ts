import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FakeHost } from "@lolka-streamdeck/fake-host";
import type { MockRpcServer } from "@lolka-streamdeck/mock-rpc";
import ports from "../../../tools/e2e-ports.json";
import { startMockOnPort } from "./mock-helper";
import { connectPi } from "./pi-helper";

const PORT = ports.mirabox;
const PREFIX = "com.lolka.streamdock.lolkax";
const FOLDER = join(fileURLToPath(new URL("../../..", import.meta.url)), `dist-e2e/p${PORT}/mirabox/${PREFIX}.sdPlugin`);
const DATA_PREFIX = "data:image/svg+xml;charset=utf8,";

let mock: MockRpcServer;
let host: FakeHost;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const images = (context: string): string[] =>
  host.forContext(context, "setImage").map((m) => String((m.payload as { image?: string }).image ?? ""));
const svg = (dataUrl: string | undefined): string => decodeURIComponent((dataUrl ?? "").slice(DATA_PREFIX.length));
const lastSvg = (context: string): string => svg(images(context).at(-1));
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
  host = await FakeHost.start("mirabox");
  await host.launch({ entry: join(FOLDER, "plugin/index.js"), cwd: FOLDER, pluginUuid: PREFIX });
});

afterAll(async () => {
  await host.stop();
  await mock.close();
});

describe("Stream Dock: запуск без приложения", () => {
  it("если приложение недоступно, плагин завершается с ошибкой, а не с кодом 0", () => {
    const result = spawnSync(process.execPath, [join(FOLDER, "plugin/index.js"), "-port", "1", "-pluginUUID", PREFIX, "-registerEvent", "registerPlugin", "-info", "{}"], {
      encoding: "utf8",
      timeout: 8000,
    });
    expect(result.status).toBe(1);
  });
});

describe(`Stream Dock: собранный плагин на Node ${process.versions.node}`, () => {
  it("регистрируется в приложении", () => {
    expect(host.messages.find((m) => m.event === "registerPlugin")?.uuid).toBe(PREFIX);
  });

  it("кнопка «Микрофон»: явная картинка в виде URL-кодированного SVG, состояние 0", async () => {
    host.willAppear(PREFIX, "mute", "m-mute");
    await waitFor(() => mock.listConnections().some((c) => c.authenticated), "вход плагина в Lolka X");
    await waitFor(() => lastSvg("m-mute").includes('fill="#242429"'), "картинка кнопки на связи");
    expect(states("m-mute").at(-1)).toBe(0);
    expect(images("m-mute").at(-1)?.startsWith(DATA_PREFIX)).toBe(true);
    expect(lastSvg("m-mute")).not.toMatch(/<image|opacity|filter/);
  });

  it("нажатие выключает микрофон, картинка красная и состояние 1", async () => {
    host.keyDown(PREFIX, "mute", "m-mute");
    await waitFor(() => mock.voiceSettings.mute, "mute в Lolka X");
    host.keyUp(PREFIX, "mute", "m-mute");
    await waitFor(() => states("m-mute").at(-1) === 1, "состояние 1");
    await waitFor(() => lastSvg("m-mute").includes("#ed4245"), "красная картинка");
    mock.changeVoiceSettingsFromApp({ mute: false });
    await waitFor(() => states("m-mute").at(-1) === 0, "состояние 0");
  });

  it("регулятор с экраном: картинка в размер экрана, поворот меняет громкость", async () => {
    host.willAppear(PREFIX, "volume-knob", "m-knob", { dial: true, settings: { target: "output", step: 10 } });
    await waitFor(() => images("m-knob").some((i) => i.startsWith(DATA_PREFIX)), "экран регулятора");
    expect(lastSvg("m-knob")).toContain('width="200" height="100"');
    expect(lastSvg("m-knob")).toContain("Звук");
    host.dialRotate(PREFIX, "volume-knob", "m-knob", 2);
    await waitFor(() => mock.voiceSettings.output.volume === 120, "громкость 120");
    await waitFor(() => lastSvg("m-knob").includes("120 %"), "экран 120 %");
    host.dialDown(PREFIX, "volume-knob", "m-knob");
    host.dialUp(PREFIX, "volume-knob", "m-knob");
    await waitFor(() => mock.voiceSettings.deaf, "звук выключен");
  });

  it("регулятор без экрана ничего не рисует, но работает", async () => {
    host.willAppear(PREFIX, "volume-knob", "m-bare", { dial: true, screen: false, settings: { target: "input", step: 5 } });
    await wait(300);
    host.dialRotate(PREFIX, "volume-knob", "m-bare", 1);
    await waitFor(() => mock.voiceSettings.input.volume === 105, "громкость микрофона 105");
    expect(images("m-bare")).toEqual([]);
  });

  it("кнопка «Громкость» (не регулятор) показывает значение подписью", async () => {
    host.willAppear(PREFIX, "volume", "m-vol", { settings: { target: "input", keyAction: "set", value: 150 } });
    await waitFor(() => lastSvg("m-vol").includes("105 %"), "подпись 105 %");
    host.keyUp(PREFIX, "volume", "m-vol");
    await waitFor(() => mock.voiceSettings.input.volume === 150, "громкость 150");
  });

  it("рация отпускается, когда кнопка исчезает с экрана", async () => {
    mock.changeVoiceSettingsFromApp({ voiceMode: "ptt" });
    host.willAppear(PREFIX, "ptt", "m-ptt");
    await waitFor(() => states("m-ptt").length > 0, "рация на экране");
    await wait(100);
    host.keyDown(PREFIX, "ptt", "m-ptt");
    await waitFor(() => mock.isPttHeld, "рация нажата");
    host.willDisappear(PREFIX, "ptt", "m-ptt");
    await waitFor(() => !mock.isPttHeld, "рация отпущена");
    mock.changeVoiceSettingsFromApp({ voiceMode: "voice_activation" });
  });

  it("обрыв Lolka X делает кнопки серыми, возвращение – обычными", async () => {
    host.willAppear(PREFIX, "voice-mode", "m-mode");
    await waitFor(() => states("m-mode").length > 0, "режим на экране");
    mock.setLoggedOut(true);
    await waitFor(() => lastSvg("m-mode").includes("#121212"), "серая кнопка");
    mock.setLoggedOut(false);
    await waitFor(() => mock.listConnections().some((c) => c.authenticated), "возврат плагина", 8000);
  });

  it("сон компьютера и запуск Lolka X приводят к новому входу", async () => {
    const before = mock.framesFor("AUTHORIZE").length;
    host.systemDidWakeUp();
    await waitFor(() => mock.framesFor("AUTHORIZE").length > before, "вход после сна", 8000);
    host.applicationDidLaunch("app.lolka.desktop.qt");
    await wait(100);
    expect(mock.listConnections().length).toBeGreaterThan(0);
  });
});

describe("Stream Dock: инспектор свойств (настоящий клиент инспектора)", () => {
  let pi: ReturnType<typeof connectPi>;
  const replies = (): Array<Record<string, unknown>> => pi.messages;
  const listOf = (kind: string): Record<string, unknown> | undefined => replies().find((m) => m.list === kind);

  beforeAll(() => {
    host.willAppear(PREFIX, "voice-channel", "m-pi");
    pi = connectPi(host, PREFIX, "voice-channel", "m-pi");
  });

  it("статус и списки доходят инспектору (ответ идёт и без action в событии – он берётся из willAppear)", async () => {
    pi.client.sendToPlugin({ t: "status" });
    await waitFor(() => replies().some((m) => m.t === "status"), "статус");
    expect(replies().find((m) => m.t === "status")).toMatchObject({ state: "connected", text: "Подключено к Lolka X" });
    pi.client.sendToPlugin({ t: "list", list: "channels", guildId: "1000", kind: "voice" });
    await waitFor(() => listOf("channels") !== undefined, "каналы");
    expect((listOf("channels")?.items as Array<{ id: string }>).map((c) => c.id)).toEqual(["3001", "3002", "3003", "3004"]);
    expect(host.rejected).toEqual([]);
  });

  it("ответ инспектору уходит, даже если событие от приложения пришло без action", async () => {
    host.send({ event: "sendToPlugin", context: "m-pi", payload: { t: "status" } });
    const before = replies().length;
    await waitFor(() => replies().length > before, "ответ на событие без action");
  });

  it("настройки канала из инспектора рисуются подписью на кнопке", async () => {
    pi.client.save({ guildId: "1000", channelId: "3001", channelName: "Голос 1" });
    await waitFor(() => lastSvg("m-pi").includes("Голос 1"), "подпись канала");
  });
});
