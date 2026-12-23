import { COLORS } from "./palette";
import type { IconName } from "./icon-names";
import { escapeXml, fitTitle, formatNumber as n, iconGroup, svgDocument } from "./svg";

export interface DialView {
  icon: IconName;
  title: string;
  value: string;
  ratio: number;
  color: string;
  background?: string;
}

const FONT = 'font-family="Arial, Helvetica, sans-serif" text-anchor="middle"';

export function renderDialSvg(view: DialView, width: number, height: number): string {
  const unit = Math.min(width, height);
  const bar = { x: width * 0.12, w: width * 0.76, h: Math.max(4, unit * 0.07), y: height * 0.86 };
  const ratio = Math.min(1, Math.max(0, view.ratio));
  const parts = [
    `<rect width="${width}" height="${height}" fill="${view.background ?? COLORS.bgDefault}"/>`,
    `<text x="${n(width / 2)}" y="${n(height * 0.17)}" font-size="${n(unit * 0.16)}" font-weight="700" fill="${COLORS.muted}" ${FONT}>` +
      `${escapeXml(fitTitle(view.title, 14))}</text>`,
    iconGroup(view.icon, (width - unit * 0.34) / 2, height * 0.24, unit * 0.34, { color: view.color }),
    `<text x="${n(width / 2)}" y="${n(height * 0.78)}" font-size="${n(unit * 0.2)}" font-weight="700" fill="${COLORS.icon}" ${FONT}>` +
      `${escapeXml(view.value)}</text>`,
    `<rect x="${n(bar.x)}" y="${n(bar.y)}" width="${n(bar.w)}" height="${n(bar.h)}" rx="${n(bar.h / 2)}" fill="${COLORS.track}"/>`,
    ratio > 0
      ? `<rect x="${n(bar.x)}" y="${n(bar.y)}" width="${n(bar.w * ratio)}" height="${n(bar.h)}" rx="${n(bar.h / 2)}" fill="${view.color}"/>`
      : "",
  ];
  return svgDocument(width, height, parts.join(""));
}
