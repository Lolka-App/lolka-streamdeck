import { createMockRpcServer, type MockRpcOptions, type MockRpcServer } from "@lolka-streamdeck/mock-rpc";
import { ConnectionManager, CLIENT_ID_STREAMDECK, type ConnectionManagerOptions } from "@lolka-streamdeck/core";

export async function waitFor(condition: () => boolean, timeoutMs = 3000, what = "условие"): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error(`не дождались: ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export interface Rig {
  servers: MockRpcServer[];
  managers: ConnectionManager[];
}

export function createRig(): {
  rig: Rig;
  mock(options?: MockRpcOptions): Promise<MockRpcServer>;
  manager(ports: number[], options?: Partial<ConnectionManagerOptions>): ConnectionManager;
  cleanup(): Promise<void>;
} {
  const rig: Rig = { servers: [], managers: [] };
  return {
    rig,
    async mock(options = {}) {
      const server = await createMockRpcServer({ port: 0, ...options });
      rig.servers.push(server);
      return server;
    },
    manager(ports, options = {}) {
      const m = new ConnectionManager({
        clientId: CLIENT_ID_STREAMDECK,
        ports,
        backoffMs: [30, 60, 120],
        connectTimeoutMs: 500,
        firstFrameTimeoutMs: 500,
        awaitingConsentAfterMs: 50,
        minSessionGapMs: 20,
        ...options,
      });
      rig.managers.push(m);
      return m;
    },
    async cleanup() {
      for (const m of rig.managers.splice(0)) m.stop();
      for (const s of rig.servers.splice(0)) await s.close();
    },
  };
}
