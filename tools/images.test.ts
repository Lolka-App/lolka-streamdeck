import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACTION_SUFFIXES, STATIC_STATE_VIEWS } from "../packages/core/src/index";
import { buildImageFiles, categoryIconSvg } from "./build-images";
import { GENERATED_PATH, LUCIDE_VERSION, generateIconsModule } from "./gen-icons";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function pngSize(buf: Buffer): [number, number] {
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

describe("генерация иконок", () => {
  it("icons.generated.ts совпадает с результатом генерации (запусти `pnpm gen:icons`)", () => {
    expect(readFileSync(GENERATED_PATH, "utf8")).toBe(generateIconsModule());
  });

  it("lucide-static закреплена на точной версии", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { devDependencies: Record<string, string> };
    expect(pkg.devDependencies["lucide-static"]).toBe(LUCIDE_VERSION);
  });
});

describe("картинки", () => {
  const files = buildImageFiles();

  it("для каждого состояния есть PNG 72 и 144 у Stream Deck и 72 у Stream Dock", () => {
    for (const name of Object.keys(STATIC_STATE_VIEWS)) {
      expect(pngSize(files.get(`elgato/imgs/states/${name}.png`) as Buffer)).toEqual([72, 72]);
      expect(pngSize(files.get(`elgato/imgs/states/${name}@2x.png`) as Buffer)).toEqual([144, 144]);
      expect(pngSize(files.get(`mirabox/imgs/states/${name}.png`) as Buffer)).toEqual([72, 72]);
    }
  });

  it("значки действий: SVG 20 у Stream Deck и PNG 40 у Stream Dock", () => {
    for (const suffix of ACTION_SUFFIXES) {
      expect(files.get(`elgato/imgs/actions/${suffix}.svg`)).toContain('width="20"');
      expect(pngSize(files.get(`mirabox/imgs/actions/${suffix}.png`) as Buffer)).toEqual([40, 40]);
    }
  });

  it("значки плагина и категории нужных размеров", () => {
    expect(pngSize(files.get("elgato/imgs/plugin/marketplace.png") as Buffer)).toEqual([256, 256]);
    expect(pngSize(files.get("elgato/imgs/plugin/marketplace@2x.png") as Buffer)).toEqual([512, 512]);
    expect(pngSize(files.get("elgato/imgs/plugin/category.png") as Buffer)).toEqual([28, 28]);
    expect(pngSize(files.get("elgato/imgs/plugin/category@2x.png") as Buffer)).toEqual([56, 56]);
    expect(pngSize(files.get("mirabox/imgs/plugin/icon.png") as Buffer)).toEqual([128, 128]);
    expect(pngSize(files.get("mirabox/imgs/plugin/category.png") as Buffer)).toEqual([48, 48]);
  });

  it("значок категории – фирменная иконка, перекрашенная в белый", () => {
    const svg = categoryIconSvg();
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).not.toContain('fill="#000"');
    expect(svg).toContain("M97.9287 23.3398");
  });

  it("результат детерминирован", () => {
    const again = buildImageFiles();
    for (const [path, content] of files) {
      expect(Buffer.compare(Buffer.from(content), Buffer.from(again.get(path) ?? "")), path).toBe(0);
    }
  });

  it("лист предпросмотра собран и самодостаточен", () => {
    const html = files.get("preview/index.html") as string;
    expect(html).toContain("Предпросмотр кнопок Lolka X");
    expect(html).not.toMatch(/src="(?!data:)/);
  });
});

describe("в коде нет нарисованных вручную фигур", () => {
  function walk(dir: string, out: string[]): void {
    for (const entry of readdirSync(dir)) {
      if (["node_modules", "dist", "__snapshots__", ".git"].includes(entry)) continue;
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path, out);
      else out.push(path);
    }
  }

  const FORBIDDEN = [
    /<path\b/,
    /\bd\s*[:=]\s*["'][Mm]/,
    /<(circle|ellipse|line|polyline|polygon)\b/,
    /\bpoints\s*[:=]/,
  ];

  it("фигуры берутся только из icons.generated.ts и фирменных файлов; в рендерерах допустимы лишь <rect> и <text>", () => {
    const all: string[] = [];
    for (const d of ["packages", "tools"]) walk(join(root, d), all);
    const offenders = all
      .filter((f) => /\.(ts|tsx|js|mjs|html|css|svg)$/.test(f))
      .filter((f) => !f.endsWith("icons.generated.ts") && !f.endsWith(".test.ts"))
      .filter((f) => FORBIDDEN.some((re) => re.test(readFileSync(f, "utf8"))))
      .map((f) => relative(root, f));
    expect(offenders).toEqual([]);
  });

  it("проверка действительно ловит нарисованное вручную", () => {
    for (const sample of ['<path d="M0 0"/>', "const d = 'M1 2'", "d: \"m3 4\"", "<circle r=1/>", "<polygon/>", "points: [1,2]"]) {
      expect(FORBIDDEN.some((re) => re.test(sample)), sample).toBe(true);
    }
    expect(FORBIDDEN.some((re) => re.test('<rect width="1"/><text x="1">a</text>'))).toBe(false);
  });

  it("фирменные файлы не изменены: контрольные суммы совпадают с исходными", () => {
    const sha = (name: string): string => createHash("sha256").update(readFileSync(join(root, "assets/brand", name))).digest("hex");
    expect(sha("app.png")).toBe("c0211d9771a92b2bdb12f2f6697955cac364c5a62c5d9dae4be4b68d18c97acd");
    expect(sha("lolka-tray.svg")).toBe("1fe0d25dea4f6b388d92c2b3e82962007c93fc69fa5951ab823bf8940f259e8a");
  });
});
