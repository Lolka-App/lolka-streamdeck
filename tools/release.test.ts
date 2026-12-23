import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { textViolations } from "../packages/core/src/index";
import { releaseNotes } from "./changelog";
import { baseVersion, bump, compareVersions, newestVersion, parseTag, tagMatches } from "./version";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string): string => readFileSync(join(root, path), "utf8");

describe("версии и теги", () => {
  it("тег должен быть vX.Y.Z, предрелиз допустим", () => {
    expect(parseTag("v0.1.0")).toBe("0.1.0");
    expect(parseTag("v0.1.0-rc.1")).toBe("0.1.0-rc.1");
    expect(() => parseTag("release-1")).toThrow();
    expect(() => parseTag("v1.2")).toThrow();
  });

  it("тег совпадает с версией проекта с точностью до суффикса предрелиза", () => {
    expect(tagMatches("v0.1.0", "0.1.0")).toBe(true);
    expect(tagMatches("v0.1.0-rc.1", "0.1.0")).toBe(true);
    expect(tagMatches("v0.2.0", "0.1.0")).toBe(false);
  });

  it("bump поднимает нужную часть", () => {
    expect(bump("0.1.0", "patch")).toBe("0.1.1");
    expect(bump("0.1.9", "minor")).toBe("0.2.0");
    expect(bump("0.9.9", "major")).toBe("1.0.0");
    expect(baseVersion("1.2.3-rc.4")).toBe("1.2.3");
  });

  it("версии сравниваются по semver: финальная новее своих предрелизов", () => {
    const ordered = ["0.1.0", "0.2.0-alpha", "0.2.0-alpha.1", "0.2.0-rc.2", "0.2.0-rc.10", "0.2.0", "0.10.0", "1.0.0"];
    for (const [i, version] of ordered.entries()) {
      for (const [j, other] of ordered.entries()) expect(compareVersions(version, other), `${version} и ${other}`).toBe(Math.sign(i - j));
    }
    expect(newestVersion(["README", "0.2.0", "0.2.0-rc.1", "0.1.9", ""])).toBe("0.2.0");
    expect(newestVersion(["README"])).toBeUndefined();
  });

  it("версия проекта и журнал изменений согласованы", () => {
    const version = (JSON.parse(read("package.json")) as { version: string }).version;
    expect(releaseNotes(version)?.trim()).toBeTruthy();
  });
});

describe("журнал изменений", () => {
  const log = "# Журнал\n\n## 0.2.0\n\n- новое\n\n## 0.1.0\n\n- первое\n- второе\n";
  it("берёт раздел нужной версии", () => {
    expect(releaseNotes("0.1.0", log)).toBe("- первое\n- второе");
    expect(releaseNotes("0.2.0", log)).toBe("- новое");
    expect(releaseNotes("9.9.9", log)).toBeNull();
  });
});

describe("документы", () => {
  it("документы без «—» и эмодзи; в README и журнале нет и « - »", () => {
    const docs = ["README.md", "CHANGELOG.md", "docs/rpc-contract.md"];
    for (const doc of docs) {
      for (const raw of read(doc).split("\n")) {
        const line = raw.replace(/^\s*[-*]\s+/, "");
        const problems = textViolations(line).filter((p) => !(p.includes("дефис") && !["README.md", "CHANGELOG.md"].includes(doc)));
        expect(problems, `${doc}: ${line}`).toEqual([]);
      }
    }
  });

  it("в README есть инструкции установки для обоих приложений и ссылки на релизы", () => {
    const readme = read("README.md");
    expect(readme).toContain("### Stream Deck");
    expect(readme).toContain("### Stream Dock");
    expect(readme).toContain("releases/latest/download/app.lolka.streamdeck.streamDeckPlugin");
    expect(readme).toContain("releases/latest/download/com.lolka.streamdock.lolkax.sdPlugin");
  });
});
