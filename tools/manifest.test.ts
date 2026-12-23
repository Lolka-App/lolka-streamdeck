import { describe, expect, it } from "vitest";
import { ACTIONS, STATIC_STATE_VIEWS, textViolations } from "../packages/core/src/index";
import {
  ELGATO_PLUGIN_UUID,
  MIRABOX_PLUGIN_UUID,
  elgatoManifest,
  miraboxLocalization,
  miraboxManifest,
} from "./build-manifest";

type Json = Record<string, unknown>;

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, out);
  return out;
}

describe("манифест Stream Deck", () => {
  const manifest = elgatoManifest({ version: "0.1.0" });
  const actions = manifest.Actions as Json[];

  it("общие поля", () => {
    expect(manifest.UUID).toBe("app.lolka.streamdeck");
    expect(manifest.SDKVersion).toBe(3);
    expect(manifest.Software).toEqual({ MinimumVersion: "7.1" });
    expect(manifest.Nodejs).toEqual({ Version: "24" });
    expect(manifest.CodePath).toBe("bin/plugin.js");
    expect(manifest.ApplicationsToMonitor).toEqual({
      mac: ["app.lolka.desktop.qt", "app.lolka.desktop.qt.club"],
      windows: ["LolkaX.exe"],
    });
    expect(manifest.Version).toBe("0.1.0.0");
  });

  it("сборка для разработки включает отладку Node", () => {
    expect(elgatoManifest({ version: "0.1.0", dev: true }).Nodejs).toEqual({ Version: "24", Debug: "enabled" });
  });

  it("15 действий с уникальными UUID, картинки состояний из таблицы существуют", () => {
    expect(actions).toHaveLength(15);
    expect(new Set(actions.map((a) => a.UUID)).size).toBe(15);
    for (const a of actions) {
      for (const s of a.States as Json[]) expect(STATIC_STATE_VIEWS[(s.Image as string).replace("imgs/states/", "")]).toBeDefined();
    }
  });

  it("регуляторы только у громкости и громкости собеседника, раскладка $B1", () => {
    const withEncoder = actions.filter((a) => (a.Controllers as string[]).includes("Encoder"));
    expect(withEncoder.map((a) => a.UUID)).toEqual([`${ELGATO_PLUGIN_UUID}.volume`, `${ELGATO_PLUGIN_UUID}.user-volume`]);
    for (const a of withEncoder) expect((a.Encoder as Json).layout).toBe("$B1");
  });

  it("рация и обратная рация не ставятся в мультидействия и логику", () => {
    for (const suffix of ["ptt", "push-to-mute"]) {
      const a = actions.find((x) => x.UUID === `${ELGATO_PLUGIN_UUID}.${suffix}`) as Json;
      expect(a.SupportedInMultiActions).toBe(false);
      expect(a.SupportedInKeyLogicActions).toBe(false);
    }
  });

  it("состояния вручную не переключаются, подпись кнопки рисуем сами", () => {
    for (const a of actions) {
      expect(a.DisableAutomaticStates).toBe(true);
      expect(a.UserTitleEnabled).toBe(false);
    }
  });

  it("все тексты – русские, без запрещённых знаков", () => {
    const bad = strings({ ...manifest, $schema: undefined, URL: undefined }).filter((t) => textViolations(t).length > 0);
    expect(bad).toEqual([]);
  });
});

describe("манифест Stream Dock", () => {
  const manifest = miraboxManifest({ version: "0.1.0" });
  const actions = manifest.Actions as Json[];

  it("общие поля", () => {
    expect(manifest.UUID).toBe("com.lolka.streamdock.lolkax");
    expect(manifest.Software).toEqual({ MinimumVersion: "3.10.191.0421" });
    expect(manifest.Nodejs).toEqual({ Version: "20" });
    expect(manifest.CodePath).toBe("plugin/index.js");
  });

  it("регуляторы – отдельные действия с -knob, 17 действий", () => {
    expect(actions).toHaveLength(ACTIONS.length + 2);
    const knobs = actions.filter((a) => (a.Controllers as string[]).includes("Knob"));
    expect(knobs.map((a) => a.UUID)).toEqual([`${MIRABOX_PLUGIN_UUID}.volume-knob`, `${MIRABOX_PLUGIN_UUID}.user-volume-knob`]);
    expect(new Set(actions.map((a) => a.UUID)).size).toBe(actions.length);
    for (const a of actions) expect((a.Controllers as string[]).includes("Encoder")).toBe(false);
  });

  it("выравнивание по центру, размер шрифта строкой", () => {
    for (const a of actions) for (const s of a.States as Json[]) {
      expect(s.TitleAlignment).toBe("center");
      expect(typeof s.FontSize).toBe("string");
    }
  });

  it("русская локализация и все тексты без запрещённых знаков", () => {
    const ru = miraboxLocalization();
    expect(Object.keys(ru)).toContain(`${MIRABOX_PLUGIN_UUID}.mute`);
    const bad = strings({ manifest: { ...manifest, URL: undefined }, ru }).filter((t) => textViolations(t).length > 0);
    expect(bad).toEqual([]);
  });
});
