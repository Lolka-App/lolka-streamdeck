import type { ConnectionKind } from "../state/store";

export type PiListKind = "guilds" | "channels" | "sounds" | "users" | "devices";

export type PiRequest =
  | { t: "status" }
  | { t: "retryAuth" }
  | { t: "launch" }
  | { t: "list"; list: PiListKind; guildId?: string; kind?: "voice" | "text"; target?: "input" | "output" };

export interface PiItem {
  id: string;
  name: string;
  group?: string;
  type?: number;
  guildId?: string;
}

export type PiReply =
  | { t: "status"; state: ConnectionKind; text: string }
  | { t: "list"; list: PiListKind; items: PiItem[]; error?: string };

export function isPiRequest(value: unknown): value is PiRequest {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v.t === "status" || v.t === "retryAuth" || v.t === "launch") return true;
  return v.t === "list" && ["guilds", "channels", "sounds", "users", "devices"].includes(String(v.list));
}
