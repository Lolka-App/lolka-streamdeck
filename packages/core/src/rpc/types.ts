export const RPC_PROTOCOL_VERSION = 1;
export const RPC_SUPPORTED_PROTOCOL = 1;

export const RPC_PORT_FIRST = 6463;
export const RPC_PORT_LAST = 6472;

export const LOGOUT_CLOSE_REASON = "User logged out";

export const RpcErrorCode = {
  UNKNOWN: 1000,
  SERVICE_UNAVAILABLE: 1001,
  BAD_ARGS: 4000,
  UNSUPPORTED_COMMAND: 4002,
  BAD_GUILD: 4003,
  BAD_EVENT: 4004,
  BAD_CHANNEL: 4005,
  FORBIDDEN: 4006,
  BAD_CLIENT_ID: 4007,
  BAD_TOKEN: 4009,
  BAD_USER: 4010,
  BAD_SOUND: 4018,
  CONSENT_DENIED: 5000,
  SELECT_TIMEOUT: 5001,
  FORCE_REQUIRED: 5003,
  RATE_LIMITED: 5011,
} as const;
export type RpcErrorCodeValue = (typeof RpcErrorCode)[keyof typeof RpcErrorCode];

export const RpcCloseCode = {
  NORMAL: 1000,
  UNSUPPORTED: 1003,
  TOO_BIG: 1009,
  BAD_CLIENT_ID: 4000,
  BAD_ORIGIN: 4001,
  CONSENT_REVOKED: 4003,
  BAD_VERSION: 4004,
  BAD_ENCODING: 4005,
} as const;

export const RESERVED_CLIENT_IDS = ["1001", "1002"] as const;

export const RPC_COMMANDS = [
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
  "TOGGLE_VIDEO",
  "TOGGLE_SCREENSHARE",
  "PUSH_TO_TALK",
  "GET_SOUNDBOARD_SOUNDS",
  "PLAY_SOUNDBOARD_SOUND",
  "lolka.SET_USER_STATUS",
  "lolka.PUSH_TO_MUTE",
  "lolka.OPEN_SCREENSHARE_PICKER",
] as const;
export type RpcCommandName = (typeof RPC_COMMANDS)[number];

export const RPC_EVENTS = [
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
export type RpcEventName = (typeof RPC_EVENTS)[number];

export const RPC_CHANNEL_EVENTS = [
  "SPEAKING_START",
  "SPEAKING_STOP",
  "VOICE_STATE_CREATE",
  "VOICE_STATE_UPDATE",
  "VOICE_STATE_DELETE",
] as const satisfies readonly RpcEventName[];

export const RPC_EVENTS_WITH_INITIAL_STATE = [
  "VOICE_SETTINGS_UPDATE",
  "VIDEO_STATE_UPDATE",
  "SCREENSHARE_STATE_UPDATE",
  "VOICE_CONNECTION_STATUS",
  "lolka.USER_STATUS_UPDATE",
] as const satisfies readonly RpcEventName[];

export interface RpcRequestFrame<A = unknown> {
  cmd: string;
  args?: A;
  evt?: string;
  nonce: string;
}

export type Empty = null;

export interface RpcResponseFrame<D = unknown> {
  cmd: string;
  data: D;
  evt: null;
  nonce: string;
}

export interface RpcErrorData {
  code: number;
  message: string;
}

export interface RpcErrorFrame {
  cmd: string;
  evt: "ERROR";
  data: RpcErrorData;
  nonce: string | null;
}

export interface RpcDispatchFrame<D = unknown> {
  cmd: "DISPATCH";
  evt: string;
  data: D;
  nonce: null;
}

export type RpcServerFrame = RpcResponseFrame | RpcErrorFrame | RpcDispatchFrame;

export interface RpcUser {
  id: string;
  username: string;
  discriminator: string;
  global_name: string | null;
  avatar: string | null;
  bot: boolean;
}

export type UserStatus = "online" | "idle" | "dnd" | "invisible";
export const USER_STATUSES: readonly UserStatus[] = ["online", "idle", "dnd", "invisible"];
export const USER_STATUS_DURATIONS = [15, 60, 480, 1440, 4320] as const;

export interface PanValue {
  left: number;
  right: number;
}

export interface VoiceStateFlags {
  mute: boolean;
  deaf: boolean;
  self_mute: boolean;
  self_deaf: boolean;
  suppress: boolean;
}

export interface VoiceStateEntry {
  nick: string;
  mute: boolean;
  volume: number;
  pan: PanValue;
  voice_state: VoiceStateFlags;
  user: RpcUser;
}

export const ChannelType = {
  TEXT: 0,
  DM: 1,
  VOICE: 2,
  GROUP_DM: 3,
  CATEGORY: 4,
  ANNOUNCEMENT: 5,
  STAGE: 13,
} as const;

export interface RpcChannel {
  id: string;
  guild_id: string | null;
  name: string;
  type: number;
  bitrate?: number;
  user_limit?: number;
  position?: number;
  topic?: string;
  voice_states?: VoiceStateEntry[];
  messages?: unknown[];
}

export interface RpcGuild {
  id: string;
  name: string;
  icon_url: string | null;
}

export interface RpcChannelListItem {
  id: string;
  name: string;
  type: number;
  parent_id: string | null;
  position: number;
}

export interface SoundboardSound {
  sound_id: string;
  name: string;
  volume: number;
  emoji_id: string | null;
  emoji_name: string | null;
  guild_id: string;
  user_id: string | null;
  available: boolean;
}

export interface AudioDevice {
  id: string;
  name: string;
}

export interface AudioIoSettings {
  device_id: string;
  volume: number;
  available_devices: AudioDevice[];
}

export type VoiceModeType = "PUSH_TO_TALK" | "VOICE_ACTIVITY";
export type LolkaVoiceMode = "always_on" | "ptt" | "voice_activation";

export interface VoiceModeSettings {
  type: VoiceModeType;
  auto_threshold: boolean;
  threshold: number;
  shortcut: unknown[];
  delay: number;
}

export interface VoiceSettings {
  input: AudioIoSettings;
  output: AudioIoSettings;
  mode: VoiceModeSettings;
  automatic_gain_control: boolean;
  echo_cancellation: boolean;
  noise_suppression: boolean;
  qos: boolean;
  silence_warning: boolean;
  deaf: boolean;
  mute: boolean;
  lolka: {
    voice_mode: LolkaVoiceMode;
    mic_permission: string;
    input_volume_max: number;
    output_volume_max: number;
  };
}

export interface VoiceSettingsPatch {
  input?: { device_id?: string; volume?: number };
  output?: { device_id?: string; volume?: number };
  mode?: { type?: VoiceModeType };
  mute?: boolean;
  deaf?: boolean;
}

export type VoiceConnectionState =
  | "DISCONNECTED"
  | "CONNECTING"
  | "ICE_CHECKING"
  | "VOICE_CONNECTING"
  | "VOICE_CONNECTED"
  | "VOICE_DISCONNECTED"
  | "NO_ROUTE";

export interface VoiceConnectionStatusData {
  state: VoiceConnectionState;
  hostname: string | null;
  pings: Array<{ time: number; value: number }>;
  average_ping: number;
  last_ping: number;
}

export interface ReadyLolkaBlock {
  app: string;
  version: string;
  protocol: number;
  commands: string[];
  events: string[];
}

export interface ReadyData {
  v: number;
  config: { cdn_host: string; api_endpoint: string; environment: string };
  lolka: ReadyLolkaBlock;
}

export interface AuthorizeArgs {
  client_id: string;
  prompt?: "consent";
}

export interface AuthenticateData {
  access_token: string;
  user: RpcUser;
  scopes: string[];
  expires: string;
  application: { id: string; name: string; icon: string | null; description: string; rpc_origins: string[] };
}

export interface SelectVoiceChannelArgs {
  channel_id: string | null;
  force?: boolean;
  navigate?: boolean;
  timeout?: number;
}

export interface SetUserVoiceSettingsArgs {
  user_id: string;
  volume: number;
  mute?: boolean;
  pan?: PanValue;
}

export interface SetUserVoiceSettingsData {
  user_id: string;
  volume: number;
  mute: boolean;
  pan: PanValue;
}

export interface PlaySoundboardSoundArgs {
  sound_id: string;
  guild_id: string;
}

export interface SetUserStatusArgs {
  status: UserStatus;
  duration_minutes: (typeof USER_STATUS_DURATIONS)[number] | null;
}

export interface ActiveArgs {
  active: boolean;
}

export interface ChannelIdArgs {
  channel_id: string;
}

export interface RpcCommandMap {
  AUTHORIZE: { args: AuthorizeArgs; data: { code: string } };
  AUTHENTICATE: { args: { access_token: string }; data: AuthenticateData };
  SUBSCRIBE: { args: Record<string, never> | ChannelIdArgs; data: { evt: string } };
  UNSUBSCRIBE: { args: Record<string, never> | ChannelIdArgs; data: { evt: string } };
  GET_GUILDS: { args: Record<string, never>; data: { guilds: RpcGuild[] } };
  GET_CHANNELS: { args: { guild_id: string }; data: { channels: RpcChannelListItem[] } };
  GET_CHANNEL: { args: ChannelIdArgs; data: RpcChannel };
  GET_SELECTED_VOICE_CHANNEL: { args: Record<string, never>; data: RpcChannel | null };
  SELECT_VOICE_CHANNEL: { args: SelectVoiceChannelArgs; data: RpcChannel | null };
  SELECT_TEXT_CHANNEL: { args: ChannelIdArgs; data: RpcChannel };
  GET_VOICE_SETTINGS: { args: Record<string, never>; data: VoiceSettings };
  SET_VOICE_SETTINGS: { args: VoiceSettingsPatch; data: VoiceSettings };
  SET_USER_VOICE_SETTINGS: { args: SetUserVoiceSettingsArgs; data: SetUserVoiceSettingsData };
  TOGGLE_VIDEO: { args: Record<string, never>; data: Empty };
  TOGGLE_SCREENSHARE: { args: Record<string, never>; data: Empty };
  PUSH_TO_TALK: { args: ActiveArgs; data: Empty };
  GET_SOUNDBOARD_SOUNDS: { args: Record<string, never>; data: SoundboardSound[] };
  PLAY_SOUNDBOARD_SOUND: { args: PlaySoundboardSoundArgs; data: Empty };
  "lolka.SET_USER_STATUS": { args: SetUserStatusArgs; data: { status: UserStatus } };
  "lolka.PUSH_TO_MUTE": { args: ActiveArgs; data: Empty };
  "lolka.OPEN_SCREENSHARE_PICKER": { args: Record<string, never>; data: Empty };
}

export interface VoiceChannelSelectData {
  channel_id: string | null;
  guild_id: string | null;
}

export interface SpeakingData {
  user_id: string;
  channel_id: string;
}

export interface ActiveStateData {
  active: boolean;
}

export interface ScreenshareStateData extends ActiveStateData {
  pid: null;
  application: null;
}

export interface RpcEventMap {
  VOICE_SETTINGS_UPDATE: VoiceSettings;
  VOICE_CHANNEL_SELECT: VoiceChannelSelectData;
  VOICE_CONNECTION_STATUS: VoiceConnectionStatusData;
  SPEAKING_START: SpeakingData;
  SPEAKING_STOP: SpeakingData;
  VOICE_STATE_CREATE: VoiceStateEntry;
  VOICE_STATE_UPDATE: VoiceStateEntry;
  VOICE_STATE_DELETE: VoiceStateEntry;
  VIDEO_STATE_UPDATE: ActiveStateData;
  SCREENSHARE_STATE_UPDATE: ScreenshareStateData;
  "lolka.USER_STATUS_UPDATE": { status: UserStatus };
}
