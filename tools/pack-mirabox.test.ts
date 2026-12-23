import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildElgato, buildMirabox } from "./build";
import { MIRABOX_FOLDER } from "./build-manifest";
import { packMirabox, verifyMiraboxPackage } from "./pack-mirabox";

let tmp: string;
let folder: string;
let elgatoFolder: string;

beforeAll(async () => {
  tmp = mkdtempSync(join(tmpdir(), "lolka-pack-"));
  const options = { dev: false, rpcPort: null, version: "0.1.0", outDir: join(tmp, "dist") };
  folder = await buildMirabox(options);
  elgatoFolder = await buildElgato(options);
});

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("установщик Stream Dock", () => {
  it("файл называется <папка>.sdPlugin без .zip, внутри ровно одна папка с тем же именем", () => {
    const file = packMirabox(folder, join(tmp, "release"));
    expect(file.endsWith(`/${MIRABOX_FOLDER}`)).toBe(true);
    const entries = Object.keys(unzipSync(new Uint8Array(readFileSync(file)))).filter((p) => !p.endsWith("/"));
    expect(new Set(entries.map((p) => p.split("/")[0]))).toEqual(new Set([MIRABOX_FOLDER]));
    expect(entries).toContain(`${MIRABOX_FOLDER}/manifest.json`);
    expect(entries).toContain(`${MIRABOX_FOLDER}/plugin/index.js`);
    expect(entries).toContain(`${MIRABOX_FOLDER}/ru.json`);
  });

  it("упаковка детерминирована", () => {
    const a = readFileSync(packMirabox(folder, join(tmp, "r1")));
    const b = readFileSync(packMirabox(folder, join(tmp, "r2")));
    expect(Buffer.compare(a, b)).toBe(0);
  });

  it("обратная проверка ловит сломанные установщики", () => {
    const good = new Uint8Array(readFileSync(packMirabox(folder, join(tmp, "r3"))));
    const entries = unzipSync(good);
    const write = (name: string, files: Record<string, Uint8Array>): string => {
      mkdirSync(join(tmp, "bad"), { recursive: true });
      const path = join(tmp, "bad", name);
      writeFileSync(path, zipSync(files));
      return path;
    };
    expect(() => verifyMiraboxPackage(write(`${MIRABOX_FOLDER}.zip`, entries))).toThrow(/\.zip/);
    expect(() => verifyMiraboxPackage(write("wrong.sdPlugin", entries))).toThrow(/ровно одна папка/);
    expect(() => verifyMiraboxPackage(write(MIRABOX_FOLDER, { ...entries, "other/file.txt": new Uint8Array([1]) }))).toThrow(/ровно одна папка/);
    const withoutCode = { ...entries };
    delete withoutCode[`${MIRABOX_FOLDER}/plugin/index.js`];
    expect(() => verifyMiraboxPackage(write(MIRABOX_FOLDER, withoutCode))).toThrow(/нет файла plugin\/index.js/);
    const withoutImage = { ...entries };
    delete withoutImage[`${MIRABOX_FOLDER}/imgs/states/mute-0.png`];
    expect(() => verifyMiraboxPackage(write(MIRABOX_FOLDER, withoutImage))).toThrow(/нет картинки состояния/);
  });

  it("в обоих плагинах лежат лицензия и уведомления о сторонних компонентах", () => {
    for (const dir of [folder, elgatoFolder]) {
      expect(readFileSync(join(dir, "LICENSE"), "utf8")).toContain("MIT License");
      const notices = readFileSync(join(dir, "THIRD_PARTY_NOTICES.txt"), "utf8");
      for (const name of ["lucide", "Feather", "ws ", "@elgato/streamdeck", "zod"]) expect(notices).toContain(name);
    }
  });

  it("одиночный файл плагина Stream Dock не тянет модули: нет require внешних пакетов", () => {
    const code = readFileSync(join(folder, "plugin/index.js"), "utf8");
    const externals = [...code.matchAll(/require\("([^"./][^"]*)"\)/g)].map((m) => m[1]).filter((m) => !m?.startsWith("node:"));
    const builtins = new Set(["events", "https", "http", "net", "tls", "crypto", "stream", "url", "zlib", "buffer", "fs", "path", "os", "child_process", "util", "assert", "string_decoder", "querystring", "tty", "readline", "dns", "dgram", "module"]);
    expect(externals.filter((m) => !builtins.has(m as string) && m !== "bufferutil" && m !== "utf-8-validate")).toEqual([]);
  });
});
