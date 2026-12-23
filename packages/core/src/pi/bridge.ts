import { RpcRequestError } from "../rpc/errors";
import type { ConnectionManager } from "../rpc/manager";
import { ChannelType, type RpcGuild } from "../rpc/types";
import { connectionTexts, errorText, piTexts } from "../strings.ru";
import type { Logger } from "../util/logger";
import { noopLogger } from "../util/logger";
import { isPiRequest, type PiItem, type PiReply, type PiRequest } from "./protocol";

export interface PiBridgeOptions {
  launch: () => void | Promise<void>;
  log?: Logger;
}

const VOICE_TYPES: readonly number[] = [ChannelType.VOICE, ChannelType.STAGE];
const TEXT_TYPES: readonly number[] = [ChannelType.TEXT, ChannelType.ANNOUNCEMENT];

export class PiBridge {
  private readonly log: Logger;

  constructor(
    private readonly manager: ConnectionManager,
    private readonly options: PiBridgeOptions,
  ) {
    this.log = options.log ?? noopLogger;
  }

  statusReply(): PiReply {
    const state = this.manager.connection;
    return { t: "status", state, text: connectionTexts[state] };
  }

  watch(send: (reply: PiReply) => void): () => void {
    let last = this.manager.connection;
    send(this.statusReply());
    return this.manager.store.subscribe((state) => {
      if (state.connection === last) return;
      last = state.connection;
      send(this.statusReply());
    });
  }

  async handle(raw: unknown, send: (reply: PiReply) => void): Promise<void> {
    if (!isPiRequest(raw)) {
      this.log.warn("инспектор прислал непонятное сообщение");
      return;
    }
    switch (raw.t) {
      case "status":
        send(this.statusReply());
        return;
      case "retryAuth":
        if (this.manager.connection === "denied") await this.manager.retryAuth();
        send(this.statusReply());
        return;
      case "launch":
        await this.options.launch();
        return;
      case "list":
        send(await this.list(raw));
    }
  }

  private async list(request: Extract<PiRequest, { t: "list" }>): Promise<PiReply> {
    const { list } = request;
    try {
      if (list === "users") return { t: "list", list, items: this.users() };
      if (list === "devices") return { t: "list", list, items: this.devices(request.target ?? "input") };
      if (!this.manager.isConnected) return { t: "list", list, items: [], error: connectionTexts[this.manager.connection] };
      if (list === "guilds") return { t: "list", list, items: (await this.guilds()).map((g) => ({ id: g.id, name: g.name })) };
      if (list === "channels") return { t: "list", list, items: await this.channels(request) };
      return { t: "list", list, items: await this.sounds() };
    } catch (error) {
      this.log.warn(`список ${list}: ${String(error)}`);
      const message = error instanceof RpcRequestError ? errorText(error.code) : piTexts.listFailed;
      return { t: "list", list, items: [], error: message };
    }
  }

  private async guilds(): Promise<RpcGuild[]> {
    return (await this.manager.request("GET_GUILDS", {})).guilds;
  }

  private async channels(request: { guildId?: string; kind?: "voice" | "text" }): Promise<PiItem[]> {
    if (request.guildId === undefined) return [];
    const { channels } = await this.manager.request("GET_CHANNELS", { guild_id: request.guildId });
    const categories = new Map(channels.filter((c) => c.type === ChannelType.CATEGORY).map((c) => [c.id, c.name]));
    const wanted = request.kind === "text" ? TEXT_TYPES : VOICE_TYPES;
    return channels
      .filter((c) => wanted.includes(c.type))
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        ...(c.parent_id !== null && categories.has(c.parent_id) ? { group: categories.get(c.parent_id) } : {}),
      }));
  }

  private async sounds(): Promise<PiItem[]> {
    const [sounds, guilds] = await Promise.all([this.manager.request("GET_SOUNDBOARD_SOUNDS", {}), this.guilds()]);
    const names = new Map(guilds.map((g) => [g.id, g.name]));
    const order = new Map(guilds.map((g, i) => [g.id, i + 1]));
    const rank = (guildId: string): number => (guildId === "0" ? 0 : (order.get(guildId) ?? Number.MAX_SAFE_INTEGER));
    return sounds
      .filter((s) => s.available)
      .sort((a, b) => rank(a.guild_id) - rank(b.guild_id))
      .map((s) => ({
        id: s.sound_id,
        name: s.name,
        guildId: s.guild_id,
        group: s.guild_id === "0" ? piTexts.standardSounds : (names.get(s.guild_id) ?? s.guild_id),
      }));
  }

  private users(): PiItem[] {
    const state = this.manager.store.state;
    return [...state.voiceStates.values()]
      .filter((v) => v.user.id !== state.selfUserId)
      .map((v) => ({ id: v.user.id, name: v.nick || v.user.global_name || v.user.username }));
  }

  private devices(target: "input" | "output"): PiItem[] {
    const settings = this.manager.store.state.voiceSettings;
    return (settings?.[target].available_devices ?? []).map((d) => ({ id: d.id, name: d.name }));
  }
}
