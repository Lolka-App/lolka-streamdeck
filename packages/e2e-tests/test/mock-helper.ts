import { createMockRpcServer, type MockRpcServer } from "@lolka-streamdeck/mock-rpc";

export async function startMockOnPort(port: number): Promise<MockRpcServer> {
  try {
    return await createMockRpcServer({ port });
  } catch (error) {
    if ((error as { code?: string }).code === "EADDRINUSE") {
      throw new Error(`Порт ${port} для E2E занят. Освободи его или поменяй порты в tools/e2e-ports.json (запущенную Lolka X не трогай).`);
    }
    throw error;
  }
}
