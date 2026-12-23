import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { ACTIONS } from "../packages/core/src/index";
import type { BuildOptions } from "./build";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function piHtml(page: string): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Lolka X</title>
<link rel="stylesheet" href="pi.css">
</head>
<body data-page="${page}">
<div id="root"></div>
<script src="pi.js"></script>
</body>
</html>
`;
}

export function buildPiFiles(_flavour: "elgato" | "mirabox", options: Pick<BuildOptions, "dev" | "rpcPort">): Map<string, string> {
  const files = new Map<string, string>();
  const bundle = buildSync({
    entryPoints: [join(root, "packages/pi/src/main.ts")],
    bundle: true,
    write: false,
    format: "iife",
    target: ["chrome100", "es2019"],
    platform: "browser",
    define: {
      __LOLKA_RPC_PORT__: options.rpcPort === null ? "null" : String(options.rpcPort),
      __LOLKA_DEV__: options.dev ? "true" : "false",
    },
    legalComments: "none",
    minify: !options.dev,
    logLevel: "warning",
  });
  const output = bundle.outputFiles[0];
  if (!output) throw new Error("esbuild не вернул инспектор");
  files.set("ui/pi.js", output.text);
  files.set("ui/pi.css", readFileSync(join(root, "packages/pi/src/pi.css"), "utf8"));
  for (const page of new Set(ACTIONS.map((a) => a.piPage))) files.set(`ui/${page}.html`, piHtml(page));
  return files;
}
