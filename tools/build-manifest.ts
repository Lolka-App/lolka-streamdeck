import { ACTIONS, pluginTexts, type ActionSpec } from "../packages/core/src/index";

export const ELGATO_PLUGIN_UUID = "app.lolka.streamdeck";
export const MIRABOX_PLUGIN_UUID = "com.lolka.streamdock.lolkax";
export const MIRABOX_FOLDER = `${MIRABOX_PLUGIN_UUID}.sdPlugin`;
export const ELGATO_FOLDER = `${ELGATO_PLUGIN_UUID}.sdPlugin`;

const MONITORED_MAC = ["app.lolka.desktop.qt", "app.lolka.desktop.qt.club"];
const MONITORED_WINDOWS = ["LolkaX.exe"];
const URL = "https://lolka.app";

export interface ManifestOptions {
  version: string;
  dev?: boolean;
}

export function elgatoActionUuid(suffix: string): string {
  return `${ELGATO_PLUGIN_UUID}.${suffix}`;
}

export function miraboxActionUuid(suffix: string, knob = false): string {
  return `${MIRABOX_PLUGIN_UUID}.${suffix}${knob ? "-knob" : ""}`;
}

function states(spec: ActionSpec): Array<Record<string, unknown>> {
  return Array.from({ length: spec.states }, (_, i) => ({ Image: `imgs/states/${spec.suffix}-${i}`, ShowTitle: false }));
}

function elgatoAction(spec: ActionSpec): Record<string, unknown> {
  const action: Record<string, unknown> = {
    Name: spec.name,
    UUID: elgatoActionUuid(spec.suffix),
    Icon: `imgs/actions/${spec.suffix}`,
    Tooltip: spec.tooltip,
    Controllers: spec.controllers === "both" ? ["Keypad", "Encoder"] : ["Keypad"],
    States: states(spec),
    DisableAutomaticStates: true,
    UserTitleEnabled: false,
    SupportedInMultiActions: spec.multiAction,
    PropertyInspectorPath: `ui/${spec.piPage}.html`,
  };
  if (!spec.multiAction) action.SupportedInKeyLogicActions = false;
  if (spec.dial) {
    action.Encoder = {
      layout: "$B1",
      TriggerDescription: {
        Rotate: spec.dial.rotate,
        Push: spec.dial.push,
        Touch: spec.dial.touch,
        LongTouch: spec.dial.longTouch,
      },
    };
  }
  return action;
}

export function elgatoManifest(options: ManifestOptions): Record<string, unknown> {
  return {
    $schema: "https://schemas.elgato.com/streamdeck/plugins/manifest.json",
    UUID: ELGATO_PLUGIN_UUID,
    Name: pluginTexts.name,
    Category: pluginTexts.category,
    Author: pluginTexts.author,
    Description: pluginTexts.descriptionElgato,
    Version: `${options.version}.0`,
    URL,
    Icon: "imgs/plugin/marketplace",
    CategoryIcon: "imgs/plugin/category",
    SDKVersion: 3,
    Software: { MinimumVersion: "7.1" },
    OS: [
      { Platform: "mac", MinimumVersion: "14" },
      { Platform: "windows", MinimumVersion: "10" },
    ],
    Nodejs: options.dev ? { Version: "24", Debug: "enabled" } : { Version: "24" },
    CodePath: "bin/plugin.js",
    ApplicationsToMonitor: { mac: MONITORED_MAC, windows: MONITORED_WINDOWS },
    Actions: ACTIONS.map(elgatoAction),
  };
}

function miraboxAction(spec: ActionSpec, knob: boolean): Record<string, unknown> {
  const name = knob ? `${spec.name}${pluginTexts.knobSuffix}` : spec.name;
  return {
    Name: name,
    UUID: miraboxActionUuid(spec.suffix, knob),
    Icon: `imgs/actions/${spec.suffix}`,
    Tooltip: knob && spec.dial ? spec.dial.rotate : spec.tooltip,
    Controllers: [knob ? "Knob" : "Keypad"],
    States: states(spec).map((s) => ({ ...s, TitleAlignment: "center", FontSize: "12" })),
    DisableAutomaticStates: true,
    UserTitleEnabled: false,
    SupportedInMultiActions: spec.multiAction,
    PropertyInspectorPath: `ui/${spec.piPage}.html`,
  };
}

export function miraboxActions(): Array<Record<string, unknown>> {
  return ACTIONS.flatMap((spec) => [miraboxAction(spec, false), ...(spec.dial ? [miraboxAction(spec, true)] : [])]);
}

export function miraboxManifest(options: ManifestOptions): Record<string, unknown> {
  return {
    UUID: MIRABOX_PLUGIN_UUID,
    Name: pluginTexts.name,
    Category: pluginTexts.category,
    Author: pluginTexts.author,
    Description: pluginTexts.descriptionMirabox,
    Version: options.version,
    URL,
    Icon: "imgs/plugin/icon",
    CategoryIcon: "imgs/plugin/category",
    SDKVersion: 3,
    Software: { MinimumVersion: "3.10.191.0421" },
    OS: [
      { Platform: "mac", MinimumVersion: "14" },
      { Platform: "windows", MinimumVersion: "10" },
    ],
    Nodejs: { Version: "20" },
    CodePath: "plugin/index.js",
    ApplicationsToMonitor: { mac: [...MONITORED_MAC, "Lolka X"], windows: MONITORED_WINDOWS },
    Actions: miraboxActions(),
  };
}

export function miraboxLocalization(): Record<string, unknown> {
  const result: Record<string, unknown> = {
    Name: pluginTexts.name,
    Description: pluginTexts.descriptionMirabox,
    Category: pluginTexts.category,
  };
  for (const a of miraboxActions()) result[a.UUID as string] = { Name: a.Name, Tooltip: a.Tooltip };
  return result;
}
