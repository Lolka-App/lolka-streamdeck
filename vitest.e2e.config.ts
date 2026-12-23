import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/e2e-tests/test/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
