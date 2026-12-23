import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ICON_NAMES } from "../packages/core/src/render/icon-names";

export const LUCIDE_VERSION = "0.525.0";
const ALLOWED_TAGS = ["path", "circle", "rect", "line", "polyline", "ellipse"];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const GENERATED_PATH = join(root, "packages/core/src/render/icons.generated.ts");

function lucideDir(): string {
  const require = createRequire(import.meta.url);
  const pkg = JSON.parse(readFileSync(require.resolve("lucide-static/package.json"), "utf8")) as { version: string };
  if (pkg.version !== LUCIDE_VERSION) throw new Error(`нужна lucide-static ${LUCIDE_VERSION}, стоит ${pkg.version}`);
  return join(dirname(require.resolve("lucide-static/package.json")), "icons");
}

type Element = [string, Record<string, string>];

function parseIcon(name: string, svg: string): Element[] {
  const body = svg.slice(svg.indexOf("<svg"));
  const inner = body.slice(body.indexOf(">") + 1, body.lastIndexOf("</svg>"));
  const elements: Element[] = [];
  for (const m of inner.matchAll(/<([a-z]+)\s([^>]*?)\/>/g)) {
    const tag = m[1] ?? "";
    if (!ALLOWED_TAGS.includes(tag)) throw new Error(`иконка ${name}: тег <${tag}> не разрешён`);
    const attrs: Record<string, string> = {};
    for (const a of (m[2] ?? "").matchAll(/([a-z0-9-]+)="([^"]*)"/g)) attrs[a[1] ?? ""] = a[2] ?? "";
    elements.push([tag, attrs]);
  }
  if (elements.length === 0) throw new Error(`иконка ${name}: нет элементов`);
  return elements;
}

export function generateIconsModule(): string {
  const dir = lucideDir();
  const lines: string[] = [
    `export const LUCIDE_VERSION = "${LUCIDE_VERSION}";`,
    "",
    'export type IconElement = readonly [tag: string, attrs: Readonly<Record<string, string>>];',
    "",
    "export const ICONS: Readonly<Record<string, readonly IconElement[]>> = {",
  ];
  for (const name of [...ICON_NAMES].sort()) {
    const elements = parseIcon(name, readFileSync(join(dir, `${name}.svg`), "utf8"));
    lines.push(`  "${name}": [`);
    for (const [tag, attrs] of elements) lines.push(`    [${JSON.stringify(tag)}, ${JSON.stringify(attrs)}],`);
    lines.push("  ],");
  }
  lines.push("};", "");
  return lines.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(GENERATED_PATH, generateIconsModule());
  console.log(`записан ${GENERATED_PATH}`);
}
