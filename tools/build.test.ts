import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseBuildArgs } from "./build";
import ports from "./e2e-ports.json";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("аргументы сборки", () => {
  it("dev-сборка без порта отклоняется: она переберёт все порты и может постучаться в настоящую Lolka X", () => {
    expect(() => parseBuildArgs(["--dev"])).toThrow(/--dev требует --rpc-port/);
    expect(() => parseBuildArgs(["--dev", "--only", "elgato"])).toThrow(/--rpc-port/);
  });

  it("порт без --dev и неверный порт отклоняются", () => {
    expect(() => parseBuildArgs(["--rpc-port", "6499"])).toThrow(/только вместе с --dev/);
    expect(() => parseBuildArgs(["--dev", "--rpc-port", "70000"])).toThrow(/1-65535/);
    expect(() => parseBuildArgs(["--dev", "--rpc-port", "abc"])).toThrow(/1-65535/);
  });

  it("обычная и dev-сборка с портом принимаются; версия без суффикса предрелиза", () => {
    expect(parseBuildArgs([])).toMatchObject({ dev: false, rpcPort: null, only: null });
    expect(parseBuildArgs(["--dev", "--rpc-port", "6499", "--only", "mirabox"])).toMatchObject({ dev: true, rpcPort: 6499, only: "mirabox" });
    expect(parseBuildArgs([]).version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("CLI сборки выходит с кодом 2 на ошибке аргументов", () => {
    const result = spawnSync(join(root, "node_modules/.bin/tsx"), [join(root, "tools/build.ts"), "--dev"], { cwd: root, encoding: "utf8" });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--dev требует --rpc-port");
  });
});

describe("порты E2E", () => {
  it("лежат вне диапазона Lolka X 6463-6472 и вне порта ручной отладки 6499", () => {
    for (const port of Object.values(ports)) {
      expect(port < 6463 || port > 6472).toBe(true);
      expect(port).not.toBe(6499);
    }
    expect(new Set(Object.values(ports)).size).toBe(2);
  });

  it("сборка для E2E и тесты берут порты из одного файла", () => {
    expect(readFileSync(join(root, "tools/build-e2e.ts"), "utf8")).toContain("e2e-ports.json");
    for (const name of ["elgato", "mirabox"]) {
      expect(readFileSync(join(root, `packages/e2e-tests/test/${name}.test.ts`), "utf8")).toContain("e2e-ports.json");
    }
  });
});
