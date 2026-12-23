import { ACTION_SUFFIXES, type ActionSuffix } from "./render/static-images";

export interface ActionSpec {
  suffix: ActionSuffix;
  name: string;
  tooltip: string;
  controllers: "keypad" | "both";
  states: 1 | 2;
  multiAction: boolean;
  piPage: ActionSuffix;
  dial?: { rotate: string; push: string; touch: string; longTouch: string };
}

export const ACTIONS: readonly ActionSpec[] = [
  {
    suffix: "mute",
    name: "Микрофон",
    tooltip: "Включает и выключает микрофон. Удержание – выключить только на время нажатия",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "mute",
  },
  {
    suffix: "deafen",
    name: "Звук",
    tooltip: "Включает и выключает звук. Удержание – выключить только на время нажатия",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "deafen",
  },
  {
    suffix: "ptt",
    name: "Рация",
    tooltip: "Говори, пока кнопка нажата. Работает в режиме рации",
    controllers: "keypad",
    states: 2,
    multiAction: false,
    piPage: "ptt",
  },
  {
    suffix: "push-to-mute",
    name: "Обратная рация",
    tooltip: "Микрофон выключен, пока кнопка нажата",
    controllers: "keypad",
    states: 2,
    multiAction: false,
    piPage: "push-to-mute",
  },
  {
    suffix: "camera",
    name: "Камера",
    tooltip: "Включает и выключает камеру в голосовом канале",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "camera",
  },
  {
    suffix: "screenshare",
    name: "Трансляция",
    tooltip: "Запускает и останавливает трансляцию. Удержание – выбор источника",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "screenshare",
  },
  {
    suffix: "leave",
    name: "Выйти из голосового",
    tooltip: "Выходит из голосового канала",
    controllers: "keypad",
    states: 1,
    multiAction: true,
    piPage: "leave",
  },
  {
    suffix: "voice-channel",
    name: "Голосовой канал",
    tooltip: "Заходит в выбранный голосовой канал. Удержание – зайти и открыть канал в Lolka X",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "voice-channel",
  },
  {
    suffix: "text-channel",
    name: "Текстовый канал",
    tooltip: "Открывает выбранный текстовый канал в Lolka X",
    controllers: "keypad",
    states: 1,
    multiAction: true,
    piPage: "text-channel",
  },
  {
    suffix: "soundboard",
    name: "Звуковая панель",
    tooltip: "Проигрывает выбранный звук в голосовом канале",
    controllers: "keypad",
    states: 1,
    multiAction: true,
    piPage: "soundboard",
  },
  {
    suffix: "status",
    name: "Статус",
    tooltip: "Ставит выбранный статус на выбранное время",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "status",
  },
  {
    suffix: "volume",
    name: "Громкость",
    tooltip: "Громкость микрофона или звука. Регулятор крутит громкость, нажатие выключает, удержание ставит 100 %",
    controllers: "both",
    states: 2,
    multiAction: true,
    piPage: "volume",
    dial: { rotate: "Громкость", push: "Выключить", touch: "Выключить", longTouch: "Сбросить на 100 %" },
  },
  {
    suffix: "user-volume",
    name: "Громкость собеседника",
    tooltip: "Громкость выбранного собеседника в голосовом канале",
    controllers: "both",
    states: 1,
    multiAction: true,
    piPage: "user-volume",
    dial: { rotate: "Громкость", push: "Ноль и обратно", touch: "Ноль и обратно", longTouch: "Сбросить на 100 %" },
  },
  {
    suffix: "audio-device",
    name: "Устройство звука",
    tooltip: "Переключает микрофон или устройство вывода звука",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "audio-device",
  },
  {
    suffix: "voice-mode",
    name: "Режим голоса",
    tooltip: "Переключает режим голоса: рация или по голосу",
    controllers: "keypad",
    states: 2,
    multiAction: true,
    piPage: "voice-mode",
  },
];

export const KNOB_SUFFIX = "-knob";

export function parseActionSuffix(raw: string): { suffix: ActionSuffix; knob: boolean } | null {
  const knob = raw.endsWith(KNOB_SUFFIX);
  const base = knob ? raw.slice(0, -KNOB_SUFFIX.length) : raw;
  const found = ACTION_SUFFIXES.find((s) => s === base);
  return found ? { suffix: found, knob } : null;
}
