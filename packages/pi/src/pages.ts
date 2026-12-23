import type { ActionSpec } from "@lolka-streamdeck/core/actions-table";
import type { PiItem, PiListKind } from "@lolka-streamdeck/core/pi-protocol";
import { buttonTexts, piTexts } from "@lolka-streamdeck/core/strings";

export type ValueType = "string" | "number" | "nullNumber";

export interface ChoiceOption {
  value: string;
  label: string;
}

export type Field =
  | { kind: "hint"; text: string }
  | { kind: "choice"; label: string; setting: string; options: ChoiceOption[]; valueType: ValueType; fallback: string }
  | { kind: "number"; label: string; setting: string; min: number; max: number; fallback: number }
  | { kind: "checkbox"; label: string; setting: string }
  | {
      kind: "remote";
      label: string;
      list: PiListKind;
      idSetting: string;
      nameSetting?: string;
      typeSetting?: string;
      guildSetting?: string;
      channelKind?: "voice" | "text";
      guildFrom?: string;
      targetFrom?: string;
      refresh: boolean;
      emptyText: string;
      dependsOn?: string[];
    }
  | { kind: "dev"; label: string };

export interface Page {
  fields: Field[];
}

const STEPS: ChoiceOption[] = [
  { value: "1", label: piTexts.steps.s1 },
  { value: "2", label: piTexts.steps.s2 },
  { value: "5", label: piTexts.steps.s5 },
  { value: "10", label: piTexts.steps.s10 },
];

const DURATIONS: ChoiceOption[] = [
  { value: "", label: piTexts.durations.forever },
  { value: "15", label: piTexts.durations.m15 },
  { value: "60", label: piTexts.durations.h1 },
  { value: "480", label: piTexts.durations.h8 },
  { value: "1440", label: piTexts.durations.h24 },
  { value: "4320", label: piTexts.durations.d3 },
];

const hint = (text: string): Field => ({ kind: "hint", text });
const stepField = (): Field => ({
  kind: "choice",
  label: piTexts.step,
  setting: "step",
  options: STEPS,
  valueType: "number",
  fallback: "5",
});
const guildField = (): Field => ({
  kind: "remote",
  label: piTexts.server,
  list: "guilds",
  idSetting: "guildId",
  refresh: true,
  emptyText: piTexts.emptyList,
});
const channelField = (kind: "voice" | "text"): Field => ({
  kind: "remote",
  label: piTexts.channel,
  list: "channels",
  idSetting: "channelId",
  nameSetting: "channelName",
  typeSetting: "channelType",
  channelKind: kind,
  guildFrom: "guildId",
  refresh: false,
  emptyText: piTexts.emptyList,
  dependsOn: ["guildId"],
});

function keyActionField(options: Array<keyof typeof piTexts.keyActions>): Field {
  return {
    kind: "choice",
    label: piTexts.action,
    setting: "keyAction",
    options: options.map((value) => ({ value, label: piTexts.keyActions[value] })),
    valueType: "string",
    fallback: options[0] ?? "set",
  };
}

export function pageFor(suffix: ActionSpec["piPage"], dial: boolean, dev: { port: number | null } | null): Page {
  const fields: Field[] = [];
  switch (suffix) {
    case "mute":
      fields.push(hint(piTexts.hints.mute));
      break;
    case "deafen":
      fields.push(hint(piTexts.hints.deafen));
      break;
    case "ptt":
      fields.push(hint(piTexts.hints.ptt));
      break;
    case "push-to-mute":
      fields.push(hint(piTexts.hints.pushToMute));
      break;
    case "camera":
      fields.push(hint(piTexts.hints.camera));
      break;
    case "screenshare":
      fields.push(hint(piTexts.hints.screenshare));
      break;
    case "leave":
      fields.push(hint(piTexts.hints.leave));
      break;
    case "voice-mode":
      fields.push(hint(piTexts.hints.voiceMode));
      break;
    case "voice-channel":
      fields.push(guildField(), channelField("voice"), hint(piTexts.hints.voiceChannel));
      break;
    case "text-channel":
      fields.push(guildField(), channelField("text"), hint(piTexts.hints.textChannel));
      break;
    case "soundboard":
      fields.push(
        {
          kind: "remote",
          label: piTexts.sound,
          list: "sounds",
          idSetting: "soundId",
          nameSetting: "soundName",
          guildSetting: "guildId",
          refresh: true,
          emptyText: piTexts.emptyList,
        },
        hint(piTexts.hints.soundboard),
      );
      break;
    case "status":
      fields.push(
        {
          kind: "choice",
          label: piTexts.status,
          setting: "status",
          options: (["online", "idle", "dnd", "invisible"] as const).map((value) => ({ value, label: piTexts.statuses[value] })),
          valueType: "string",
          fallback: "online",
        },
        { kind: "choice", label: piTexts.duration, setting: "durationMinutes", options: DURATIONS, valueType: "nullNumber", fallback: "" },
        { kind: "checkbox", label: piTexts.toggleBack, setting: "toggleBack" },
      );
      break;
    case "volume":
      fields.push({
        kind: "choice",
        label: piTexts.target,
        setting: "target",
        options: [
          { value: "input", label: piTexts.targets.input },
          { value: "output", label: piTexts.targets.output },
        ],
        valueType: "string",
        fallback: "input",
      });
      if (dial) fields.push(stepField(), hint(piTexts.hints.volumeDial));
      else
        fields.push(
          keyActionField(["set", "up", "down"]),
          { kind: "number", label: piTexts.value, setting: "value", min: 0, max: 200, fallback: 100 },
          stepField(),
        );
      break;
    case "user-volume":
      fields.push({
        kind: "remote",
        label: piTexts.user,
        list: "users",
        idSetting: "userId",
        nameSetting: "userName",
        refresh: true,
        emptyText: piTexts.emptyUsers,
      });
      if (dial) fields.push(stepField(), hint(piTexts.hints.userVolumeDial));
      else
        fields.push(
          keyActionField(["set", "up", "down", "mute"]),
          { kind: "number", label: piTexts.value, setting: "value", min: 0, max: 200, fallback: 100 },
          stepField(),
        );
      break;
    case "audio-device":
      fields.push(
        {
          kind: "choice",
          label: piTexts.deviceType,
          setting: "kind",
          options: [
            { value: "input", label: piTexts.deviceTypes.input },
            { value: "output", label: piTexts.deviceTypes.output },
          ],
          valueType: "string",
          fallback: "input",
        },
        {
          kind: "remote",
          label: piTexts.device,
          list: "devices",
          idSetting: "deviceId",
          nameSetting: "deviceName",
          targetFrom: "kind",
          refresh: true,
          emptyText: piTexts.emptyList,
          dependsOn: ["kind"],
        },
      );
      break;
  }
  if (dev) fields.push({ kind: "dev", label: `${piTexts.devSection}: ${piTexts.devPort}` });
  return { fields };
}

export function coerce(type: ValueType, raw: string): string | number | null {
  if (type === "string") return raw;
  if (type === "nullNumber") return raw === "" ? null : Number(raw);
  return Number(raw);
}

export function toControl(type: ValueType, value: unknown, fallback: string): string {
  if (value === null || value === undefined) return type === "nullNumber" ? "" : fallback;
  return String(value);
}

export function selectionSettings(
  field: Extract<Field, { kind: "remote" }>,
  item: PiItem | undefined,
  current: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...current };
  const set = (key: string | undefined, value: unknown): void => {
    if (key === undefined) return;
    if (value === undefined) delete next[key];
    else next[key] = value;
  };
  set(field.idSetting, item?.id);
  set(field.nameSetting, item?.name);
  set(field.typeSetting, item?.type);
  set(field.guildSetting, item?.guildId);
  return next;
}

export function listRequest(field: Extract<Field, { kind: "remote" }>, settings: Record<string, unknown>): Record<string, unknown> {
  const request: Record<string, unknown> = { t: "list", list: field.list };
  if (field.channelKind !== undefined) request.kind = field.channelKind;
  if (field.guildFrom !== undefined) {
    const guildId = settings[field.guildFrom];
    if (typeof guildId === "string") request.guildId = guildId;
  }
  if (field.targetFrom !== undefined) request.target = settings[field.targetFrom] === "output" ? "output" : "input";
  return request;
}

export const commonTexts = { refresh: buttonTexts.refreshList, retry: buttonTexts.retry, launch: buttonTexts.launch };
