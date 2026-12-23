import { RESERVED_CLIENT_ID } from "./contract";

export const REAL_URL = process.env.LOLKA_RPC_URL ?? null;
export const IS_REAL = REAL_URL !== null;
export const CLIENT_ID = process.env.LOLKA_RPC_CLIENT_ID ?? RESERVED_CLIENT_ID;
export const VOICE_CHANNEL_ID = process.env.LOLKA_RPC_VOICE_CHANNEL_ID ?? (IS_REAL ? null : "3001");
export const SECOND_VOICE_CHANNEL_ID = process.env.LOLKA_RPC_SECOND_VOICE_CHANNEL_ID ?? (IS_REAL ? null : "3002");
export const CHECK_BROWSER_ORIGIN = !IS_REAL || process.env.LOLKA_RPC_CHECK_ORIGIN === "1";
