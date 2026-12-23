import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/{src,test}/**/*.test.ts", "tools/**/*.test.ts"],
    exclude: ["packages/e2e-tests/**", "**/node_modules/**"],
    environment: "node",
    testTimeout: 15_000,
  },
});
