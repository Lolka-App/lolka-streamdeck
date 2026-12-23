import type { RpcClient } from "./client";
import { RpcClosedError, RpcRequestError } from "./errors";
import { RpcErrorCode, type AuthenticateData } from "./types";

export type AuthOutcome =
  | { kind: "ok"; user: AuthenticateData["user"] }
  | { kind: "denied" }
  | { kind: "failed"; error: Error };

export interface AuthContext {
  client: RpcClient;
  clientId: string;
  prompt?: "consent";
  onAwaitingConsent: () => void;
  awaitingConsentAfterMs: number;
}

export type AuthStrategy = (context: AuthContext) => Promise<AuthOutcome>;

export const authorizeThenAuthenticate: AuthStrategy = async ({
  client,
  clientId,
  prompt,
  onAwaitingConsent,
  awaitingConsentAfterMs,
}) => {
  const timer = setTimeout(onAwaitingConsent, awaitingConsentAfterMs);
  try {
    const { code } = await client.request("AUTHORIZE", prompt ? { client_id: clientId, prompt } : { client_id: clientId });
    clearTimeout(timer);
    const data = await client.request("AUTHENTICATE", { access_token: code });
    return { kind: "ok", user: data.user };
  } catch (error) {
    clearTimeout(timer);
    if (error instanceof RpcRequestError && error.code === RpcErrorCode.CONSENT_DENIED) return { kind: "denied" };
    if (error instanceof RpcClosedError || error instanceof RpcRequestError) return { kind: "failed", error };
    return { kind: "failed", error: error instanceof Error ? error : new Error(String(error)) };
  }
};
