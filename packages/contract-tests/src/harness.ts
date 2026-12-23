import { createMockRpcServer, type MockRpcServer } from "@lolka-streamdeck/mock-rpc";
import { CLIENT_ID, REAL_URL } from "./env";
import { RawRpcClient, type ConnectOptions } from "./raw-client";

export interface Target {
  url: string;
  mock: MockRpcServer | null;
  stop(): Promise<void>;
}

export async function startTarget(): Promise<Target> {
  if (REAL_URL) return { url: REAL_URL, mock: null, stop: async () => undefined };
  const mock = await createMockRpcServer({ port: 0 });
  return { url: mock.url, mock, stop: () => mock.close() };
}

const open: RawRpcClient[] = [];

export function connect(target: Target, overrides: Partial<ConnectOptions> = {}): RawRpcClient {
  const client = new RawRpcClient({ url: target.url, clientId: CLIENT_ID, ...overrides });
  open.push(client);
  return client;
}

export async function connectAuthed(target: Target): Promise<RawRpcClient> {
  const client = connect(target);
  await client.ready;
  const { code } = await client.call<{ code: string }>("AUTHORIZE", { client_id: CLIENT_ID });
  const auth = await client.call<{ user: { id: string } }>("AUTHENTICATE", { access_token: code });
  client.userId = auth.user.id;
  return client;
}

export function closeAll(): void {
  for (const client of open.splice(0)) client.close();
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
