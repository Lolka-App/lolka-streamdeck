import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync, type Zippable } from "fflate";
import { MIRABOX_FOLDER } from "./build-manifest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const FIXED_MTIME = new Date(Date.UTC(2020, 0, 1)).getTime();

export function packMirabox(pluginFolder: string, outDir: string): string {
  const name = basename(pluginFolder);
  if (!name.endsWith(".sdPlugin")) throw new Error(`папка плагина должна называться «*.sdPlugin», а не «${name}»`);
  const files: Zippable = {};
  for (const file of walk(pluginFolder)) {
    const inside = relative(pluginFolder, file).split(sep).join("/");
    files[`${name}/${inside}`] = [readFileSync(file), { mtime: FIXED_MTIME, level: 9 }];
  }
  mkdirSync(outDir, { recursive: true });
  const target = join(outDir, name);
  writeFileSync(target, zipSync(files));
  verifyMiraboxPackage(target);
  return target;
}

export function verifyMiraboxPackage(file: string): void {
  const name = basename(file);
  if (name.endsWith(".zip")) throw new Error(`имя установщика не должно оканчиваться на .zip: ${name}`);
  if (!name.endsWith(".sdPlugin")) throw new Error(`имя установщика должно оканчиваться на .sdPlugin: ${name}`);
  const entries = unzipSync(new Uint8Array(readFileSync(file)));
  const paths = Object.keys(entries).filter((p) => !p.endsWith("/"));
  if (paths.length === 0) throw new Error("в установщике нет файлов");
  const tops = new Set(paths.map((p) => p.split("/")[0]));
  if (tops.size !== 1 || !tops.has(name)) {
    throw new Error(`в установщике должна быть ровно одна папка «${name}», а есть: ${[...tops].join(", ")}`);
  }
  for (const p of paths) {
    if (p.includes("..") || p.startsWith("/") || p.includes("\\")) throw new Error(`недопустимый путь в установщике: ${p}`);
  }
  const read = (inner: string): Uint8Array => {
    const data = entries[`${name}/${inner}`];
    if (!data) throw new Error(`в установщике нет файла ${inner}`);
    return data;
  };
  const manifest = JSON.parse(new TextDecoder().decode(read("manifest.json"))) as {
    UUID: string;
    CodePath: string;
    Icon: string;
    Actions: Array<{ UUID: string; PropertyInspectorPath?: string; Icon: string; States: Array<{ Image: string }> }>;
  };
  if (`${manifest.UUID}.sdPlugin` !== name) throw new Error(`UUID манифеста «${manifest.UUID}» не совпадает с именем папки «${name}»`);
  read(manifest.CodePath);
  const hasImage = (base: string): boolean => [".png", ".svg"].some((ext) => `${name}/${base}${ext}` in entries);
  if (!hasImage(manifest.Icon)) throw new Error(`нет значка плагина ${manifest.Icon}`);
  for (const action of manifest.Actions) {
    if (!action.UUID.startsWith(`${manifest.UUID}.`)) throw new Error(`UUID действия «${action.UUID}» не начинается с UUID плагина`);
    if (!hasImage(action.Icon)) throw new Error(`нет значка действия ${action.Icon}`);
    for (const state of action.States) if (!hasImage(state.Image)) throw new Error(`нет картинки состояния ${state.Image}`);
    if (action.PropertyInspectorPath) read(action.PropertyInspectorPath);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const folder = process.argv[2] ?? join(root, "dist/mirabox", MIRABOX_FOLDER);
  const out = process.argv[3] ?? join(root, "dist/release");
  console.log(`собран ${packMirabox(folder, out)}`);
}
