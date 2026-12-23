import type { RpcClient } from "./client";
import type { RPC_CHANNEL_EVENTS, RpcEventName } from "./types";
import type { Logger } from "../util/logger";

export const GLOBAL_EVENTS: readonly RpcEventName[] = [
  "VOICE_SETTINGS_UPDATE",
  "VOICE_CHANNEL_SELECT",
  "VOICE_CONNECTION_STATUS",
  "VIDEO_STATE_UPDATE",
  "SCREENSHARE_STATE_UPDATE",
  "lolka.USER_STATUS_UPDATE",
];

export type ChannelEventName = (typeof RPC_CHANNEL_EVENTS)[number];

interface Wanted {
  evt: string;
  channelId: string | null;
}

export interface SyncResult {
  addedChannelEvents: boolean;
}

export class SubscriptionManager {
  private readonly active = new Map<string, Wanted>();
  private readonly retained = new Map<string, ReadonlySet<ChannelEventName>>();

  constructor(private readonly log: Logger) {}

  retain(consumer: string, events: readonly ChannelEventName[]): () => void {
    this.retained.set(consumer, new Set(events));
    return () => {
      this.retained.delete(consumer);
    };
  }

  reset(): void {
    this.active.clear();
  }

  private wanted(supported: ReadonlySet<string>, channelId: string | null): Map<string, Wanted> {
    const result = new Map<string, Wanted>();
    for (const evt of GLOBAL_EVENTS) {
      if (supported.has(evt)) result.set(evt, { evt, channelId: null });
    }
    if (channelId !== null) {
      for (const events of this.retained.values()) {
        for (const evt of events) {
          if (supported.has(evt)) result.set(`${evt}:${channelId}`, { evt, channelId });
        }
      }
    }
    return result;
  }

  async sync(client: RpcClient, supported: ReadonlySet<string>, channelId: string | null): Promise<SyncResult> {
    const wanted = this.wanted(supported, channelId);
    let addedChannelEvents = false;
    for (const [k, w] of [...this.active]) {
      if (wanted.has(k)) continue;
      this.active.delete(k);
      await client.unsubscribe(w.evt, w.channelId === null ? {} : { channel_id: w.channelId }).catch((error: unknown) => {
        this.log.debug(`не удалось отписаться от ${k}`, String(error));
      });
    }
    for (const [k, w] of wanted) {
      if (this.active.has(k)) continue;
      try {
        await client.subscribe(w.evt, w.channelId === null ? {} : { channel_id: w.channelId });
        this.active.set(k, w);
        if (w.channelId !== null) addedChannelEvents = true;
      } catch (error) {
        this.log.warn(`не удалось подписаться на ${k}`, String(error));
      }
    }
    return { addedChannelEvents };
  }

  get activeKeys(): string[] {
    return [...this.active.keys()];
  }
}
