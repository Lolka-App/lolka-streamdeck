import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import {
  ACTION_LIST_ICONS,
  ACTION_SUFFIXES,
  COLORS,
  RUNTIME_SAMPLE_VIEWS,
  STATIC_STATE_VIEWS,
  disconnectedView,
  dimmedView,
  renderDialSvg,
  renderIconSvg,
  renderKeySvg,
  type KeyView,
} from "../packages/core/src/index";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const brand = (name: string): Buffer => readFileSync(join(root, "assets/brand", name));

export type ImageFiles = Map<string, Buffer | string>;

export function svgToPng(svg: string, width: number): Buffer {
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render().asPng());
}

function pngFromPng(png: Buffer, size: number): Buffer {
  const href = `data:image/png;base64,${png.toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><image width="${size}" height="${size}" xlink:href="${href}"/></svg>`;
  return svgToPng(svg, size);
}

export function categoryIconSvg(): string {
  const source = brand("lolka-tray.svg").toString("utf8");
  if (!source.includes('fill="#000"')) throw new Error("в lolka-tray.svg не найден fill=\"#000\" для перекраски");
  return source.replace('fill="#000"', 'fill="#ffffff"').replace(/<!--[\s\S]*?-->/g, "");
}

export function buildImageFiles(): ImageFiles {
  const files: ImageFiles = new Map();
  const appPng = brand("app.png");
  const category = categoryIconSvg();

  for (const [name, view] of Object.entries(STATIC_STATE_VIEWS)) {
    const svg = renderKeySvg(view, 144);
    files.set(`elgato/imgs/states/${name}.png`, svgToPng(svg, 72));
    files.set(`elgato/imgs/states/${name}@2x.png`, svgToPng(svg, 144));
    files.set(`mirabox/imgs/states/${name}.png`, svgToPng(svg, 72));
  }
  for (const suffix of ACTION_SUFFIXES) {
    const icon = ACTION_LIST_ICONS[suffix];
    files.set(`elgato/imgs/actions/${suffix}.svg`, renderIconSvg(icon, "#ffffff", 20));
    files.set(`mirabox/imgs/actions/${suffix}.png`, svgToPng(renderIconSvg(icon, "#ffffff", 40), 40));
  }
  files.set("elgato/imgs/plugin/marketplace.png", pngFromPng(appPng, 256));
  files.set("elgato/imgs/plugin/marketplace@2x.png", pngFromPng(appPng, 512));
  files.set("elgato/imgs/plugin/category.png", svgToPng(category, 28));
  files.set("elgato/imgs/plugin/category@2x.png", svgToPng(category, 56));
  files.set("mirabox/imgs/plugin/icon.png", pngFromPng(appPng, 128));
  files.set("mirabox/imgs/plugin/category.png", svgToPng(category, 48));
  files.set("preview/index.html", previewHtml(appPng, category));
  return files;
}

function cell(label: string, svg: string): string {
  return `<figure><div class="img">${svg}</div><figcaption>${label}</figcaption></figure>`;
}

function previewHtml(appPng: Buffer, category: string): string {
  const states = Object.entries(STATIC_STATE_VIEWS).map(([name, view]) => cell(name, renderKeySvg(view, 144)));
  const samples = Object.entries(RUNTIME_SAMPLE_VIEWS).map(([name, view]) => cell(name, renderKeySvg(view, 144)));
  const grey = ACTION_SUFFIXES.flatMap((suffix) => {
    const icon = ACTION_LIST_ICONS[suffix];
    const filled = suffix === "status";
    const views: Array<[string, KeyView]> = [
      [`dimmed ${suffix}`, dimmedView(icon, filled)],
      [`disconnected ${suffix}`, disconnectedView(icon, filled)],
    ];
    return views.map(([label, view]) => cell(label, renderKeySvg(view, 144)));
  });
  const dials = [
    cell("dial 200x100", renderDialSvg({ icon: "mic", title: "Микрофон", value: "120 %", ratio: 0.6, color: COLORS.active }, 200, 100)),
    cell("dial muted", renderDialSvg({ icon: "mic-off", title: "Микрофон", value: "Выкл.", ratio: 0, color: COLORS.danger }, 200, 100)),
    cell("dial 100x100", renderDialSvg({ icon: "headphones", title: "Звук", value: "100 %", ratio: 0.5, color: COLORS.active }, 100, 100)),
  ];
  const lists = ACTION_SUFFIXES.map((suffix) =>
    cell(`list ${suffix}`, `<div class="list">${renderIconSvg(ACTION_LIST_ICONS[suffix], "#ffffff", 40)}</div>`),
  );
  const brandCells = [
    cell("plugin 128", `<img width="128" height="128" src="data:image/png;base64,${appPng.toString("base64")}">`),
    cell("category", `<div class="list" style="width:56px">${category.replace(/width="18" height="18"/, 'width="56" height="56"')}</div>`),
  ];
  const section = (title: string, cells: string[]): string => `<h2>${title}</h2><div class="grid">${cells.join("")}</div>`;
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Предпросмотр кнопок</title><style>
body{background:#1b1b1f;color:#ddd;font:13px Arial,sans-serif;margin:24px}
h2{margin:28px 0 8px}.grid{display:flex;flex-wrap:wrap;gap:14px}figure{margin:0;width:150px}
.img svg{width:144px;height:144px;display:block}.list{background:#242429;display:inline-block;padding:6px}
figcaption{margin-top:4px;color:#9a9aa2;word-break:break-all}</style></head><body>
<h1>Предпросмотр кнопок Lolka X</h1>${section("Состояния из манифеста", states)}${section("Рантайм-виды", samples)}
${section("Недоступно и нет связи", grey)}${section("Экраны регуляторов", dials)}${section("Значки в списке действий", lists)}
${section("Значки плагина и категории", brandCells)}</body></html>`;
}

export function writeImageFiles(outDir: string, files: ImageFiles): void {
  for (const [path, content] of files) {
    const target = join(outDir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = buildImageFiles();
  const preview = files.get("preview/index.html");
  files.delete("preview/index.html");
  writeImageFiles(join(root, "dist/generated"), files);
  if (preview) writeImageFiles(join(root, "dist"), new Map([["preview/index.html", preview]]));
  console.log(`записано файлов: ${files.size + 1} в dist/generated и dist/preview`);
}
