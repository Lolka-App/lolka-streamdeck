export const ICON_NAMES = [
  "audio-lines",
  "circle",
  "circle-minus",
  "drum",
  "hash",
  "headphone-off",
  "headphones",
  "keyboard",
  "megaphone",
  "mic",
  "mic-off",
  "monitor",
  "monitor-off",
  "moon",
  "phone-off",
  "user",
  "video",
  "video-off",
  "volume-2",
] as const;

export type IconName = (typeof ICON_NAMES)[number];
