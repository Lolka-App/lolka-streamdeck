import { ICONS } from "./icons.generated";
import type { IconName } from "./icon-names";

export const STROKE_WIDTH = 2.4;

export function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function num(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export interface IconStyle {
  color: string;
  filled?: boolean;
}

export function iconGroup(name: IconName, x: number, y: number, size: number, style: IconStyle): string {
  const elements = ICONS[name];
  if (!elements) throw new Error(`иконки «${name}» нет в icons.generated.ts`);
  const body = elements
    .map(([tag, attrs]) => {
      const list = Object.entries(attrs)
        .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
        .join("");
      return `<${tag}${list}/>`;
    })
    .join("");
  const fill = style.filled ? style.color : "none";
  return (
    `<g transform="translate(${num(x)} ${num(y)}) scale(${num(size / 24)})" fill="${fill}" stroke="${style.color}" ` +
    `stroke-width="${STROKE_WIDTH}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`
  );
}

export function fitTitle(title: string, max: number): string {
  const chars = [...title.trim()];
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

export function svgDocument(width: number, height: number, content: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;
}

export { num as formatNumber };
