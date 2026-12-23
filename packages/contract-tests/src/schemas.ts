import { Ajv, type ValidateFunction } from "ajv";

type Schema = Record<string, unknown>;

const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };
const bool = { type: "boolean" };
const num = { type: "number" };
const int = { type: "integer" };

function obj(properties: Record<string, Schema>, required: string[] = Object.keys(properties)): Schema {
  return { type: "object", properties, required };
}
function arr(items: Schema): Schema {
  return { type: "array", items };
}

const user = obj({ id: str, username: str, discriminator: str, global_name: nullableStr, avatar: nullableStr, bot: bool });
const authUser = obj({
  id: str,
  username: str,
  discriminator: str,
  global_name: nullableStr,
  avatar: nullableStr,
  avatar_decoration_data: {},
  bot: bool,
  flags: int,
  public_flags: int,
  premium_type: int,
});
const pan = obj({ left: { type: "number", minimum: 0, maximum: 1 }, right: { type: "number", minimum: 0, maximum: 1 } });
const voiceStateEntry = obj({
  nick: str,
  mute: bool,
  volume: { type: "number", minimum: 0, maximum: 200 },
  pan,
  voice_state: obj({ mute: bool, deaf: bool, self_mute: bool, self_deaf: bool, suppress: bool }),
  user,
});
const device = obj({ id: str, name: str });
const io = obj({
  device_id: str,
  volume: { type: "number", minimum: 0, maximum: 200 },
  available_devices: { type: "array", items: device, minItems: 1 },
});
const channel = {
  ...obj(
    {
      id: str,
      guild_id: nullableStr,
      name: str,
      type: int,
      topic: str,
      bitrate: int,
      user_limit: int,
      position: int,
      voice_states: arr(voiceStateEntry),
      messages: { type: "array", maxItems: 0 },
    },
    ["id", "guild_id", "name", "type", "topic", "position", "voice_states", "messages"],
  ),
  allOf: [
    { if: { properties: { type: { enum: [2, 13] } } }, then: { required: ["bitrate", "user_limit"] } },
    { if: { properties: { type: { enum: [0, 5] } } }, then: { properties: { voice_states: { maxItems: 0 } } } },
  ],
};

export const schemas: Record<string, Schema> = {
  user,
  ready: obj(
    {
      v: { const: 1 },
      config: obj({ cdn_host: str, api_endpoint: str, environment: str }),
      lolka: obj({
        app: str,
        version: str,
        protocol: { type: "integer", minimum: 1 },
        commands: arr(str),
        events: arr(str),
      }),
    },
    ["v", "lolka"],
  ),
  code: obj({ code: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" } }),
  authenticate: obj({
    access_token: str,
    user: authUser,
    scopes: { type: "array", maxItems: 0 },
    expires: str,
    application: obj({ id: str, name: str, icon: nullableStr, description: str, rpc_origins: arr(str) }),
  }),
  guilds: obj({ guilds: arr(obj({ id: str, name: str, icon_url: nullableStr })) }),
  channelList: obj({
    channels: arr(obj({ id: str, name: str, type: int, parent_id: nullableStr, position: int })),
  }),
  channel,
  channelOrNull: { oneOf: [channel, { type: "null" }] },
  voiceSettings: obj(
    {
      input: io,
      output: io,
      mode: obj({
        type: { enum: ["PUSH_TO_TALK", "VOICE_ACTIVITY"] },
        auto_threshold: bool,
        threshold: num,
        shortcut: { type: "array" },
        delay: num,
      }),
      automatic_gain_control: bool,
      echo_cancellation: bool,
      noise_suppression: bool,
      qos: bool,
      silence_warning: bool,
      deaf: bool,
      mute: bool,
      lolka: obj({
        voice_mode: { enum: ["always_on", "ptt", "voice_activation"] },
        mic_permission: str,
        input_volume_max: { const: 200 },
        output_volume_max: { const: 200 },
      }),
    },
    [
      "input",
      "output",
      "mode",
      "automatic_gain_control",
      "echo_cancellation",
      "noise_suppression",
      "qos",
      "silence_warning",
      "deaf",
      "mute",
      "lolka",
    ],
  ),
  userVoiceSettings: obj({ user_id: str, volume: num, mute: { const: false }, pan }),
  sounds: arr(
    obj(
      {
        sound_id: str,
        name: str,
        volume: { type: "number", minimum: 0, maximum: 1 },
        emoji_id: nullableStr,
        emoji_name: nullableStr,
        guild_id: str,
        user_id: nullableStr,
        available: bool,
      },
      ["name", "sound_id", "guild_id", "volume", "emoji_id", "emoji_name", "user_id", "available"],
    ),
  ),
  statusResult: obj({ status: { enum: ["online", "idle", "dnd", "invisible"] } }),
  empty: { type: "null" },
  voiceChannelSelect: obj({ channel_id: nullableStr, guild_id: nullableStr }),
  connectionStatus: obj({
    state: {
      enum: [
        "DISCONNECTED",
        "CONNECTING",
        "ICE_CHECKING",
        "VOICE_CONNECTING",
        "VOICE_CONNECTED",
        "VOICE_DISCONNECTED",
        "NO_ROUTE",
      ],
    },
    hostname: nullableStr,
    pings: arr(obj({ time: num, value: num })),
    average_ping: num,
    last_ping: num,
  }),
  speaking: obj({ user_id: str, channel_id: str }),
  activeState: obj({ active: bool }),
  screenshareState: obj({ active: bool, pid: { type: "null" }, application: { type: "null" } }),
  voiceState: voiceStateEntry,
};

const ajv = new Ajv({ allErrors: true, strict: false });
const compiled = new Map<string, ValidateFunction>();

export function violations(schemaName: string, data: unknown): string[] {
  let validate = compiled.get(schemaName);
  if (!validate) {
    const schema = schemas[schemaName];
    if (!schema) throw new Error(`нет схемы ${schemaName}`);
    validate = ajv.compile(schema);
    compiled.set(schemaName, validate);
  }
  if (validate(data)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? ""}`);
}
