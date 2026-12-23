import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("core", () => {
  it("экспортирует имя пакета", () => {
    expect(PACKAGE_NAME).toBe("@lolka-streamdeck/core");
  });

  it("работает на ожидаемой версии Node", () => {
    expect(Number(process.versions.node.split(".")[0])).toBeGreaterThanOrEqual(20);
  });
});
