import type { IconName } from "./icon-names";
import { escapeXml, fitTitle, formatNumber as n, iconGroup, svgDocument } from "./svg";

export interface KeyView {
  icon: IconName;
  background: string;
  color: string;
  filled?: boolean;
  title?: string;
}

export const KEY_SIZE = 144;
const TITLE_MAX_CHARS = 12;
function titleFontSize(length: number): number {
  return length <= 8 ? 26 : Math.max(16, Math.floor((26 * 8) / length));
}
const FONT = 'font-family="Arial, Helvetica, sans-serif" font-weight="700" text-anchor="middle"';

export function renderKeySvg(view: KeyView, size: number = KEY_SIZE): string {
  const k = size / KEY_SIZE;
  const bg = `<rect width="${size}" height="${size}" fill="${view.background}"/>`;
  const style = { color: view.color, filled: view.filled };
  if (view.title === undefined || view.title === "") {
    const icon = 84 * k;
    return svgDocument(size, size, bg + iconGroup(view.icon, (size - icon) / 2, (size - icon) / 2, icon, style));
  }
  const icon = 64 * k;
  const title = fitTitle(view.title, TITLE_MAX_CHARS);
  const text =
    `<text x="${n(size / 2)}" y="${n(124 * k)}" font-size="${n(titleFontSize([...title].length) * k)}" fill="${view.color}" ${FONT}>` +
    `${escapeXml(title)}</text>`;
  return svgDocument(size, size, bg + iconGroup(view.icon, (size - icon) / 2, 14 * k, icon, style) + text);
}

export function renderIconSvg(icon: IconName, color: string, size: number, filled = false): string {
  return svgDocument(size, size, iconGroup(icon, 0, 0, size, { color, filled }));
}
