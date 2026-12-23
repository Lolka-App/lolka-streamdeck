import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build as esbuild } from "esbuild";
import { buildImageFiles, writeImageFiles } from "./build-images";
import {
  ELGATO_FOLDER,
  MIRABOX_FOLDER,
  elgatoManifest,
  miraboxLocalization,
  miraboxManifest,
} from "./build-manifest";
import { buildPiFiles } from "./build-pi";
import { baseVersion } from "./version";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export interface BuildOptions {
  dev: boolean;
  rpcPort: number | null;
  version: string;
  outDir: string;
}

export function rootVersion(): string {
  return (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

const LEGAL_FILES = ["LICENSE", "THIRD_PARTY_NOTICES.txt"];

function copyLegalFiles(folder: string): void {
  for (const file of LEGAL_FILES) copyFileSync(join(root, file), join(folder, file));
}

function define(options: BuildOptions): Record<string, string> {
  return { __LOLKA_RPC_PORT__: options.rpcPort === null ? "null" : String(options.rpcPort) };
}

export async function buildElgato(options: BuildOptions): Promise<string> {
  const folder = join(options.outDir, "elgato", ELGATO_FOLDER);
  rmSync(folder, { recursive: true, force: true });
  writeJson(join(folder, "manifest.json"), elgatoManifest({ version: options.version, dev: options.dev }));
  const images = buildImageFiles();
  for (const [path, content] of images) if (path.startsWith("elgato/")) writeImageFiles(folder, new Map([[path.slice("elgato/".length), content]]));
  writeImageFiles(folder, buildPiFiles("elgato", options));
  await esbuild({
    entryPoints: [join(root, "packages/elgato/src/plugin.ts")],
    outfile: join(folder, "bin/plugin.js"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    banner: { js: "import { createRequire as __lolkaCreateRequire } from 'node:module';\nconst require = __lolkaCreateRequire(import.meta.url);" },
    define: define(options),
    legalComments: "none",
    minify: !options.dev,
    sourcemap: false,
    logLevel: "warning",
  });
  writeJson(join(folder, "bin/package.json"), { type: "module" });
  copyLegalFiles(folder);
  return folder;
}

export async function buildMirabox(options: BuildOptions): Promise<string> {
  const folder = join(options.outDir, "mirabox", MIRABOX_FOLDER);
  rmSync(folder, { recursive: true, force: true });
  writeJson(join(folder, "manifest.json"), miraboxManifest({ version: options.version, dev: options.dev }));
  writeJson(join(folder, "ru.json"), miraboxLocalization());
  const images = buildImageFiles();
  for (const [path, content] of images) if (path.startsWith("mirabox/")) writeImageFiles(folder, new Map([[path.slice("mirabox/".length), content]]));
  writeImageFiles(folder, buildPiFiles("mirabox", options));
  await esbuild({
    entryPoints: [join(root, "packages/mirabox/src/index.ts")],
    outfile: join(folder, "plugin/index.js"),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    define: define(options),
    legalComments: "none",
    minify: !options.dev,
    sourcemap: false,
    logLevel: "warning",
  });
  writeJson(join(folder, "plugin/package.json"), { type: "commonjs" });
  copyLegalFiles(folder);
  return folder;
}

export interface BuildArgs extends BuildOptions {
  only: "elgato" | "mirabox" | null;
}

export function parseBuildArgs(argv: readonly string[]): BuildArgs {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      only: { type: "string" },
      dev: { type: "boolean", default: false },
      "rpc-port": { type: "string" },
      out: { type: "string", default: join(root, "dist") },
    },
  });
  const rpcPort = values["rpc-port"] === undefined ? null : Number(values["rpc-port"]);
  if (rpcPort !== null && !values.dev) throw new Error("--rpc-port нужен только вместе с --dev");
  if (values.dev && rpcPort === null) throw new Error("--dev требует --rpc-port: dev-сборка привязана к одному порту");
  if (rpcPort !== null && (!Number.isInteger(rpcPort) || rpcPort < 1 || rpcPort > 65535)) throw new Error("--rpc-port должен быть портом 1-65535");
  if (values.only !== undefined && values.only !== "elgato" && values.only !== "mirabox") throw new Error("--only: elgato или mirabox");
  return {
    dev: values.dev,
    rpcPort,
    version: baseVersion(rootVersion()),
    outDir: values.out,
    only: (values.only as "elgato" | "mirabox" | undefined) ?? null,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let args: BuildArgs;
  try {
    args = parseBuildArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
  if (args.only !== "mirabox") console.log(`собран ${await buildElgato(args)}`);
  if (args.only !== "elgato") console.log(`собран ${await buildMirabox(args)}`);
}
