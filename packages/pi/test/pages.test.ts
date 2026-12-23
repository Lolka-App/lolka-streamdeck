import { describe, expect, it } from "vitest";
import { ACTIONS } from "@lolka-streamdeck/core/actions-table";
import { textViolations } from "../../core/src/text-rules";
import { coerce, listRequest, pageFor, selectionSettings, toControl, type Field } from "../src/pages";

function strings(field: Field): string[] {
  const out: string[] = [];
  for (const value of Object.values(field)) {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) for (const o of value) if (o && typeof o === "object" && "label" in o) out.push(String((o as { label: string }).label));
  }
  return out;
}

describe("страницы инспектора", () => {
  it("у каждого действия есть страница, у регуляторов отдельный вариант", () => {
    for (const action of ACTIONS) {
      expect(pageFor(action.piPage, false, null).fields.length, action.suffix).toBeGreaterThan(0);
      if (action.dial) {
        const key = JSON.stringify(pageFor(action.piPage, false, null));
        const dial = JSON.stringify(pageFor(action.piPage, true, null));
        expect(key).not.toBe(dial);
      }
    }
  });

  it("настройки на странице не повторяются", () => {
    for (const action of ACTIONS) {
      const keys: string[] = [];
      for (const f of pageFor(action.piPage, false, null).fields) {
        if (f.kind === "choice" || f.kind === "number" || f.kind === "checkbox") keys.push(f.setting);
        if (f.kind === "remote") keys.push(f.idSetting);
      }
      expect(new Set(keys).size, action.suffix).toBe(keys.length);
    }
  });

  it("все видимые тексты – без «—», « - » и эмодзи", () => {
    const bad: string[] = [];
    for (const action of ACTIONS) {
      for (const dial of [false, true]) {
        for (const f of pageFor(action.piPage, dial, { port: 6499 }).fields) {
          for (const text of strings(f)) if (textViolations(text).length > 0) bad.push(text);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("поле для разработчиков есть только у dev-сборки", () => {
    expect(pageFor("mute", false, null).fields.some((f) => f.kind === "dev")).toBe(false);
    expect(pageFor("mute", false, { port: 6499 }).fields.some((f) => f.kind === "dev")).toBe(true);
  });

  it("тексты страницы «Статус»", () => {
    const labels = pageFor("status", false, null).fields.flatMap(strings);
    for (const text of ["Статус", "На сколько", "В сети", "Неактивен", "Не беспокоить", "Невидимый", "Навсегда", "На 15 минут", "На 1 час", "На 8 часов", "На 24 часа", "На 3 дня", "Повторное нажатие возвращает «В сети»"]) {
      expect(labels).toContain(text);
    }
  });

  it("у кнопки громкости: действие, значение, шаг; у регулятора: шаг и подсказка", () => {
    const key = pageFor("volume", false, null).fields;
    expect(key.filter((f) => f.kind === "choice" || f.kind === "number").length).toBe(4);
    const dial = pageFor("volume", true, null).fields;
    expect(dial.some((f) => f.kind === "hint" && f.text.includes("удержание – 100 %"))).toBe(true);
  });
});

describe("значения и выбор", () => {
  it("coerce и toControl", () => {
    expect(coerce("nullNumber", "")).toBeNull();
    expect(coerce("nullNumber", "60")).toBe(60);
    expect(coerce("number", "5")).toBe(5);
    expect(coerce("string", "idle")).toBe("idle");
    expect(toControl("nullNumber", null, "")).toBe("");
    expect(toControl("number", undefined, "5")).toBe("5");
    expect(toControl("string", "dnd", "online")).toBe("dnd");
  });

  it("выбор канала пишет id, название и тип; пустой выбор их очищает", () => {
    const field = pageFor("voice-channel", false, null).fields.find((f) => f.kind === "remote" && f.list === "channels");
    if (!field || field.kind !== "remote") throw new Error("нет списка каналов");
    const picked = selectionSettings(field, { id: "3001", name: "Голос 1", type: 2 }, { guildId: "1000" });
    expect(picked).toEqual({ guildId: "1000", channelId: "3001", channelName: "Голос 1", channelType: 2 });
    const cleared = selectionSettings(field, undefined, picked);
    expect(cleared).toEqual({ guildId: "1000" });
  });

  it("выбор звука запоминает сервер звука", () => {
    const field = pageFor("soundboard", false, null).fields.find((f) => f.kind === "remote");
    if (!field || field.kind !== "remote") throw new Error("нет списка звуков");
    expect(selectionSettings(field, { id: "9001", name: "Звук 1", guildId: "0" }, {})).toEqual({
      soundId: "9001",
      soundName: "Звук 1",
      guildId: "0",
    });
  });

  it("запрос списка берёт сервер и тип устройства из настроек", () => {
    const channels = pageFor("text-channel", false, null).fields.find((f) => f.kind === "remote" && f.list === "channels");
    if (!channels || channels.kind !== "remote") throw new Error("нет списка каналов");
    expect(listRequest(channels, { guildId: "1000" })).toEqual({ t: "list", list: "channels", kind: "text", guildId: "1000" });
    const devices = pageFor("audio-device", false, null).fields.find((f) => f.kind === "remote");
    if (!devices || devices.kind !== "remote") throw new Error("нет списка устройств");
    expect(listRequest(devices, { kind: "output" })).toEqual({ t: "list", list: "devices", target: "output" });
    expect(listRequest(devices, {})).toEqual({ t: "list", list: "devices", target: "input" });
  });
});
