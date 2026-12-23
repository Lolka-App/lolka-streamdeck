import type { ConnectionKind } from "./state/store";
import { RpcErrorCode } from "./rpc/types";

export const connectionTexts: Record<ConnectionKind, string> = {
  connected: "Подключено к Lolka X",
  connecting: "Ищем Lolka X…",
  disconnected: "Lolka X не запущена. Открой Lolka X – кнопки заработают сами",
  "awaiting-consent": "Подтверди доступ в окне Lolka X",
  denied: "Доступ запрещён. Разрешить его можно в настройках Lolka X",
  "logged-out": "Войди в Lolka X",
  outdated: "Обнови Lolka X, чтобы эта кнопка заработала",
  "plugin-outdated": "Обнови плагин, чтобы он работал с этой версией Lolka X",
};

export const buttonTexts = {
  launch: "Запустить Lolka X",
  retry: "Попробовать снова",
  refreshList: "Обновить список",
} as const;

const errorTexts: Record<number, string> = {
  [RpcErrorCode.UNKNOWN]: "Что-то пошло не так, попробуй ещё раз",
  [RpcErrorCode.SERVICE_UNAVAILABLE]: "Lolka X сейчас не на связи с сервером",
  [RpcErrorCode.BAD_ARGS]: "Lolka X не приняла значение. Обнови плагин",
  [RpcErrorCode.UNSUPPORTED_COMMAND]: "Обнови Lolka X, чтобы эта кнопка заработала",
  [RpcErrorCode.BAD_GUILD]: "Такого сервера больше нет",
  [RpcErrorCode.BAD_EVENT]: "Обнови Lolka X, чтобы эта кнопка заработала",
  [RpcErrorCode.BAD_CHANNEL]: "Сначала зайди в голосовой канал",
  [RpcErrorCode.FORBIDDEN]: "Не хватает прав",
  [RpcErrorCode.BAD_CLIENT_ID]: "Не получилось войти в Lolka X, попробуй ещё раз",
  [RpcErrorCode.BAD_TOKEN]: "Не получилось войти в Lolka X, попробуй ещё раз",
  [RpcErrorCode.BAD_USER]: "Для этого собеседника так нельзя",
  [RpcErrorCode.BAD_SOUND]: "Этого звука нет или он тебе недоступен",
  [RpcErrorCode.CONSENT_DENIED]: connectionTexts.denied,
  [RpcErrorCode.SELECT_TIMEOUT]: "Lolka X не успела зайти в канал",
  [RpcErrorCode.FORCE_REQUIRED]: "Ты уже в другом голосовом канале",
  [RpcErrorCode.RATE_LIMITED]: "Слишком часто, подожди секунду",
};

export function errorText(code: number): string {
  return errorTexts[code] ?? errorTexts[RpcErrorCode.UNKNOWN]!;
}

export const viewTexts = {
  microphone: "Микрофон",
  sound: "Звук",
  off: "Выкл.",
  user: "Собеседник",
  pickUser: "Выбери",
  notInChannel: "Нет в канале",
} as const;

export const pluginTexts = {
  name: "Lolka X",
  category: "Lolka X",
  author: "Lolka",
  descriptionElgato:
    "Микрофон, звук, камера, трансляция, голосовые каналы, звуковая панель и статус Lolka X на кнопках Stream Deck",
  descriptionMirabox:
    "Микрофон, звук, камера, трансляция, голосовые каналы, звуковая панель и статус Lolka X на кнопках Stream Dock",
  knobSuffix: " (регулятор)",
} as const;

export const piTexts = {
  server: "Сервер",
  channel: "Канал",
  sound: "Звук",
  user: "Собеседник",
  device: "Устройство",
  deviceType: "Тип",
  status: "Статус",
  duration: "На сколько",
  toggleBack: "Повторное нажатие возвращает «В сети»",
  target: "Что регулируем",
  step: "Шаг",
  action: "Действие",
  value: "Значение",
  pickPlaceholder: "Выбери из списка",
  standardSounds: "Стандартные",
  loading: "Загружаем список…",
  listFailed: "Не получилось загрузить список",
  emptyUsers: "Зайди в голосовой канал, чтобы выбрать собеседника",
  emptyList: "Список пуст",
  devSection: "Для разработчиков",
  devPort: "Порт Lolka X",
  targets: { input: "Микрофон", output: "Звук" },
  deviceTypes: { input: "Микрофон", output: "Наушники и динамики" },
  statuses: { online: "В сети", idle: "Неактивен", dnd: "Не беспокоить", invisible: "Невидимый" },
  durations: {
    forever: "Навсегда",
    m15: "На 15 минут",
    h1: "На 1 час",
    h8: "На 8 часов",
    h24: "На 24 часа",
    d3: "На 3 дня",
  },
  keyActions: { set: "Поставить", up: "Прибавить", down: "Убавить", mute: "Выключить" },
  steps: { s1: "1 %", s2: "2 %", s5: "5 %", s10: "10 %" },
  hints: {
    mute: "Удержание – выключить только на время нажатия",
    deafen: "Удержание – выключить только на время нажатия",
    ptt: "Работает в режиме рации. Режим меняется кнопкой «Режим голоса» или в настройках Lolka X",
    pushToMute: "Микрофон выключен, пока кнопка нажата. В режиме рации кнопка не работает",
    camera: "Работает в голосовом канале",
    screenshare: "Нажатие запускает трансляцию с последним источником, удержание – выбор источника",
    leave: "Работает в голосовом канале",
    voiceChannel: "Повторное нажатие отключает от канала. Удержание – зайти и открыть канал в Lolka X",
    textChannel: "Нажатие открывает канал в Lolka X",
    soundboard: "Звук услышат все в голосовом канале",
    volumeDial: "Нажатие на регулятор выключает микрофон или звук, удержание – 100 %",
    userVolumeDial: "Нажатие на регулятор ставит ноль и возвращает прежнюю громкость, удержание – 100 %",
    voiceMode: "Переключает режим голоса: рация и по голосу",
  },
} as const;
