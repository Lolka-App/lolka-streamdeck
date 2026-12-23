import { describe, expect, it } from "vitest";
import {
  ACTION_LIST_ICONS,
  ACTION_SUFFIXES,
  COLORS,
  ICON_NAMES,
  RUNTIME_SAMPLE_VIEWS,
  STATIC_STATE_VIEWS,
  dimmedView,
  fitTitle,
  mix,
  renderDialSvg,
  renderIconSvg,
  renderKeySvg,
  svgToDataUrl,
  type IconName,
} from "../src/index";
import { ICONS, LUCIDE_VERSION } from "../src/render/icons.generated";

describe("иконки", () => {
  it("версия lucide – 0.525.0", () => {
    expect(LUCIDE_VERSION).toBe("0.525.0");
  });

  it("каждое имя из списка есть в сгенерированном файле и наоборот", () => {
    expect(Object.keys(ICONS).sort()).toEqual([...ICON_NAMES].sort());
  });

  it("каждое действие и каждая картинка состояния ссылаются на существующую иконку", () => {
    const used = new Set<string>();
    for (const suffix of ACTION_SUFFIXES) used.add(ACTION_LIST_ICONS[suffix]);
    for (const v of [...Object.values(STATIC_STATE_VIEWS), ...Object.values(RUNTIME_SAMPLE_VIEWS)]) used.add(v.icon);
    for (const name of used) expect(ICONS[name], name).toBeDefined();
  });

  it("рендерер не принимает имя, которого нет в сгенерированном файле", () => {
    const unknown = "star" as IconName;
    expect(() => renderKeySvg({ icon: unknown, background: "#000000", color: "#ffffff" })).toThrow(/нет в icons.generated/);
    expect(() => renderIconSvg(unknown, "#ffffff", 20)).toThrow();
  });

  it("в иконках только разрешённые для SVG Tiny элементы", () => {
    const allowed = new Set(["path", "circle", "rect", "line", "polyline", "ellipse"]);
    for (const elements of Object.values(ICONS)) for (const [tag] of elements) expect(allowed.has(tag)).toBe(true);
  });
});

describe("рендер кнопки", () => {
  it("совпадает со снимком: простая кнопка", async () => {
    await expect(renderKeySvg({ icon: "mic-off", background: COLORS.danger, color: COLORS.icon })).toMatchFileSnapshot("__snapshots__/key-plain.svg");
  });

  it("совпадает со снимком: кнопка с подписью", async () => {
    await expect(renderKeySvg(RUNTIME_SAMPLE_VIEWS["voice-channel-title"]!)).toMatchFileSnapshot("__snapshots__/key-titled.svg");
  });

  it("совпадает со снимком: залитая иконка статуса", async () => {
    await expect(renderKeySvg(STATIC_STATE_VIEWS["status-1"]!)).toMatchFileSnapshot("__snapshots__/key-status.svg");
  });

  it("совпадает со снимком: экран регулятора", async () => {
    await expect(
      renderDialSvg({ icon: "mic", title: "Микрофон", value: "120 %", ratio: 0.6, color: COLORS.active }, 200, 100),
    ).toMatchFileSnapshot("__snapshots__/dial.svg");
  });

  it("результат детерминирован", () => {
    const view = RUNTIME_SAMPLE_VIEWS["soundboard-title"]!;
    expect(renderKeySvg(view)).toBe(renderKeySvg(view));
  });

  it("с подписью иконка меньше и выше, чем без неё", () => {
    const plain = renderKeySvg({ icon: "drum", background: "#242429", color: "#ffffff" });
    const titled = renderKeySvg({ icon: "drum", background: "#242429", color: "#ffffff", title: "Звук" });
    expect(plain).toContain("translate(30 30) scale(3.5)");
    expect(titled).toContain("translate(40 14) scale(2.67)");
  });

  it("экранирует подпись и обрезает длинные", () => {
    const svg = renderKeySvg({ icon: "hash", background: "#242429", color: "#ffffff", title: "<a&b>" });
    expect(svg).toContain("&lt;a&amp;b&gt;");
    expect(fitTitle("Очень длинное название", 10)).toBe("Очень дли…");
    expect(renderKeySvg({ icon: "hash", background: "#242429", color: "#ffffff", title: "Нет в канале" })).toContain('font-size="17"');
    expect(fitTitle("Короткий", 10)).toBe("Короткий");
  });

  it("размер холста масштабирует всё содержимое", () => {
    const svg = renderKeySvg({ icon: "mic", background: "#242429", color: "#ffffff" }, 72);
    expect(svg).toContain('width="72"');
    expect(svg).toContain("translate(15 15) scale(1.75)");
  });

  it("только разрешённые элементы SVG Tiny, без прозрачности и фильтров", () => {
    const svgs = [
      ...Object.values(STATIC_STATE_VIEWS),
      ...Object.values(RUNTIME_SAMPLE_VIEWS),
    ].map((v) => renderKeySvg(v));
    svgs.push(renderDialSvg({ icon: "mic", title: "М", value: "1", ratio: 0.5, color: "#ffffff" }, 100, 100));
    for (const svg of svgs) {
      const tags = new Set([...svg.matchAll(/<([a-z]+)/g)].map((m) => m[1]));
      for (const tag of tags) expect(["svg", "rect", "g", "path", "circle", "line", "polyline", "ellipse", "text"]).toContain(tag);
      expect(svg).not.toMatch(/opacity|filter|<image|<style|<script/);
    }
  });

  it("недоступная кнопка серая на цвете кнопки", () => {
    expect(dimmedView("video-off")).toEqual({ icon: "video-off", background: "#242429", color: "#72767d", filled: false });
  });
});

describe("полоса регулятора", () => {
  it("ширина заполнения ограничена диапазоном 0–1", () => {
    const over = renderDialSvg({ icon: "mic", title: "М", value: "1", ratio: 5, color: "#43a25a" }, 200, 100);
    const none = renderDialSvg({ icon: "mic", title: "М", value: "1", ratio: -1, color: "#43a25a" }, 200, 100);
    expect(over).toContain('width="152"');
    expect(over.match(/<rect/g)?.length).toBe((none.match(/<rect/g)?.length ?? 0) + 1);
  });
});

describe("прочее", () => {
  it("mix смешивает цвета", () => {
    expect(mix("#ffffff", "#000000", 0.5)).toBe("#808080");
    expect(mix("#43a25a", "#121212", 1)).toBe("#43a25a");
    expect(() => mix("red", "#000000", 0.5)).toThrow();
  });

  it("data URL для Stream Dock кодирует SVG", () => {
    const url = svgToDataUrl('<svg a="1"/>');
    expect(url.startsWith("data:image/svg+xml;charset=utf8,")).toBe(true);
    expect(decodeURIComponent(url.split(",")[1] ?? "")).toBe('<svg a="1"/>');
  });
});
