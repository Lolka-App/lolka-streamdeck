export const COLORS = {
  bgDefault: "#242429",
  bgOff: "#121212",
  bgStatus: "#2b2d31",
  icon: "#ffffff",
  iconIdle: "#b9bbbe",
  active: "#43a25a",
  danger: "#ed4245",
  connecting: "#faa61a",
  muted: "#72767d",
  track: "#3b3b42",
  status: {
    online: "#43a25a",
    idle: "#ffc04e",
    dnd: "#d83a42",
    invisible: "#82838b",
  },
} as const;

function parseHex(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m?.[1]) throw new Error(`ожидался цвет #rrggbb, пришло ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(fg: string, bg: string, amount: number): string {
  const a = parseHex(fg);
  const b = parseHex(bg);
  const channel = (i: 0 | 1 | 2): string =>
    Math.round(a[i] * amount + b[i] * (1 - amount))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}
