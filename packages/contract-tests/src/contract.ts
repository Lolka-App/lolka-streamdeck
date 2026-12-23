export const RESERVED_CLIENT_ID = "1001";
export const SECOND_RESERVED_CLIENT_ID = "1002";

export const CONTRACT_COMMANDS = [
  "AUTHORIZE",
  "AUTHENTICATE",
  "SUBSCRIBE",
  "UNSUBSCRIBE",
  "GET_GUILDS",
  "GET_CHANNELS",
  "GET_CHANNEL",
  "GET_SELECTED_VOICE_CHANNEL",
  "SELECT_VOICE_CHANNEL",
  "SELECT_TEXT_CHANNEL",
  "GET_VOICE_SETTINGS",
  "SET_VOICE_SETTINGS",
  "SET_USER_VOICE_SETTINGS",
  "PUSH_TO_TALK",
  "TOGGLE_VIDEO",
  "TOGGLE_SCREENSHARE",
  "GET_SOUNDBOARD_SOUNDS",
  "PLAY_SOUNDBOARD_SOUND",
  "lolka.SET_USER_STATUS",
  "lolka.PUSH_TO_MUTE",
  "lolka.OPEN_SCREENSHARE_PICKER",
] as const;

export const CONTRACT_EVENTS = [
  "VOICE_SETTINGS_UPDATE",
  "VOICE_CHANNEL_SELECT",
  "VOICE_CONNECTION_STATUS",
  "SPEAKING_START",
  "SPEAKING_STOP",
  "VOICE_STATE_CREATE",
  "VOICE_STATE_UPDATE",
  "VOICE_STATE_DELETE",
  "VIDEO_STATE_UPDATE",
  "SCREENSHARE_STATE_UPDATE",
  "lolka.USER_STATUS_UPDATE",
] as const;

export interface ReadyPayload {
  v: number;
  lolka: { app: string; version: string; protocol: number; commands: string[]; events: string[] };
}
export interface VoiceSettingsPayload {
  input: { volume: number; device_id: string };
  output: { volume: number; device_id: string };
  mode: { type: string };
  deaf: boolean;
  mute: boolean;
  lolka: { voice_mode: string };
}
export interface ChannelPayload {
  id: string;
}
