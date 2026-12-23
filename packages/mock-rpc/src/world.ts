import type {
  AudioDevice,
  LolkaVoiceMode,
  RpcChannel,
  RpcGuild,
  RpcUser,
  SoundboardSound,
  UserStatus,
} from "@lolka-streamdeck/core";
import { ChannelType } from "@lolka-streamdeck/core";

export interface MockChannel {
  id: string;
  guild_id: string;
  name: string;
  type: number;
  parent_id: string | null;
  position: number;
  canConnect: boolean;
}

export interface MockMember {
  user: RpcUser;
  nick: string;
  selfMute: boolean;
  selfDeaf: boolean;
}

export interface WorldData {
  self: RpcUser;
  users: RpcUser[];
  guilds: RpcGuild[];
  channels: MockChannel[];
  sounds: SoundboardSound[];
  inputDevices: AudioDevice[];
  outputDevices: AudioDevice[];
  members: Record<string, MockMember[]>;
}

export function makeUser(id: string, username: string, globalName: string | null): RpcUser {
  return { id, username, discriminator: "0", global_name: globalName, avatar: null, bot: false };
}

function channel(
  id: string,
  guildId: string,
  name: string,
  type: number,
  parentId: string | null,
  position: number,
  canConnect = true,
): MockChannel {
  return { id, guild_id: guildId, name, type, parent_id: parentId, position, canConnect };
}

function member(user: RpcUser, nick: string): MockMember {
  return { user, nick, selfMute: false, selfDeaf: false };
}

export const SELF_USER_ID = "100";

export function defaultWorld(): WorldData {
  const self = makeUser(SELF_USER_ID, "user0", "Участник 0");
  const alice = makeUser("200", "user1", "Участник 1");
  const bob = makeUser("201", "user2", "Участник 2");
  return {
    self,
    users: [self, alice, bob],
    guilds: [
      { id: "1000", name: "Тестовый сервер", icon_url: null },
      { id: "1001", name: "Второй сервер", icon_url: null },
    ],
    channels: [
      channel("2003", "1000", "тест-0", ChannelType.TEXT, null, 0),
      channel("2000", "1000", "Текстовые", ChannelType.CATEGORY, null, 1),
      channel("2001", "1000", "тест-1", ChannelType.TEXT, "2000", 2),
      channel("2002", "1000", "тест-2", ChannelType.ANNOUNCEMENT, "2000", 3),
      channel("3000", "1000", "Голосовые", ChannelType.CATEGORY, null, 4),
      channel("3001", "1000", "Голос 1", ChannelType.VOICE, "3000", 5),
      channel("3002", "1000", "Голос 2", ChannelType.VOICE, "3000", 6),
      channel("3003", "1000", "Сцена 1", ChannelType.STAGE, "3000", 7),
      channel("3004", "1000", "Голос 3", ChannelType.VOICE, "3000", 8, false),
      channel("3101", "1001", "Голос 4", ChannelType.VOICE, null, 0),
      channel("2101", "1001", "тест-3", ChannelType.TEXT, null, 1),
    ],
    sounds: [
      sound("9001", "Звук 1", "0", "👏", true),
      sound("9002", "Звук 2", "0", "🚨", true),
      sound("9003", "Звук 3", "1000", "🎺", true),
      sound("9004", "Звук 4", "1001", null, false),
    ],
    inputDevices: [
      { id: "default", name: "По умолчанию" },
      { id: "mic-usb", name: "USB-микрофон" },
    ],
    outputDevices: [
      { id: "default", name: "По умолчанию" },
      { id: "out-headset", name: "Гарнитура" },
    ],
    members: {
      "3001": [member(alice, "Участник 1"), member(bob, "Участник 2")],
      "3002": [],
      "3003": [],
      "3004": [],
      "3101": [],
    },
  };
}

function sound(id: string, name: string, guildId: string, emoji: string | null, available: boolean): SoundboardSound {
  return {
    sound_id: id,
    name,
    volume: 1,
    emoji_id: null,
    emoji_name: emoji,
    guild_id: guildId,
    user_id: null,
    available,
  };
}

export type { LolkaVoiceMode, RpcChannel, UserStatus };
