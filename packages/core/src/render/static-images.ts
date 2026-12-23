import { COLORS, mix } from "./palette";
import type { KeyView } from "./key-svg";
import type { IconName } from "./icon-names";

export const ACTION_SUFFIXES = [
  "mute",
  "deafen",
  "ptt",
  "push-to-mute",
  "camera",
  "screenshare",
  "leave",
  "voice-channel",
  "text-channel",
  "soundboard",
  "status",
  "volume",
  "user-volume",
  "audio-device",
  "voice-mode",
] as const;
export type ActionSuffix = (typeof ACTION_SUFFIXES)[number];

export const ACTION_LIST_ICONS: Readonly<Record<ActionSuffix, IconName>> = {
  mute: "mic",
  deafen: "headphones",
  ptt: "mic",
  "push-to-mute": "mic-off",
  camera: "video",
  screenshare: "monitor",
  leave: "phone-off",
  "voice-channel": "volume-2",
  "text-channel": "hash",
  soundboard: "drum",
  status: "circle",
  volume: "mic",
  "user-volume": "user",
  "audio-device": "headphones",
  "voice-mode": "audio-lines",
};

const D = COLORS.bgDefault;
const OFF = COLORS.bgOff;
const W = COLORS.icon;

export function dimmedView(icon: IconName, filled = false): KeyView {
  return { icon, background: D, color: COLORS.muted, filled };
}

export function disconnectedView(icon: IconName, filled = false): KeyView {
  return { icon, background: OFF, color: COLORS.muted, filled };
}

export const STATIC_STATE_VIEWS: Readonly<Record<string, KeyView>> = {
  "mute-0": { icon: "mic", background: D, color: W },
  "mute-1": { icon: "mic-off", background: COLORS.danger, color: W },
  "deafen-0": { icon: "headphones", background: D, color: W },
  "deafen-1": { icon: "headphone-off", background: COLORS.danger, color: W },
  "ptt-0": { icon: "mic", background: D, color: COLORS.iconIdle },
  "ptt-1": { icon: "mic", background: COLORS.active, color: W },
  "push-to-mute-0": { icon: "mic-off", background: D, color: COLORS.iconIdle },
  "push-to-mute-1": { icon: "mic-off", background: COLORS.danger, color: W },
  "camera-0": { icon: "video-off", background: D, color: W },
  "camera-1": { icon: "video", background: COLORS.active, color: W },
  "screenshare-0": { icon: "monitor-off", background: D, color: W },
  "screenshare-1": { icon: "monitor", background: COLORS.active, color: W },
  "leave-0": { icon: "phone-off", background: COLORS.danger, color: W },
  "voice-channel-0": { icon: "volume-2", background: D, color: W },
  "voice-channel-1": { icon: "volume-2", background: COLORS.active, color: W },
  "text-channel-0": { icon: "hash", background: D, color: W },
  "soundboard-0": { icon: "drum", background: D, color: W },
  "status-0": { icon: "circle", background: OFF, color: mix(COLORS.status.online, OFF, 0.45), filled: true },
  "status-1": { icon: "circle", background: COLORS.bgStatus, color: COLORS.status.online, filled: true },
  "volume-0": { icon: "mic", background: D, color: W },
  "volume-1": { icon: "mic-off", background: COLORS.danger, color: W },
  "user-volume-0": { icon: "user", background: D, color: W },
  "audio-device-0": { icon: "headphones", background: D, color: W },
  "audio-device-1": { icon: "headphones", background: COLORS.active, color: W },
  "voice-mode-0": { icon: "audio-lines", background: D, color: W },
  "voice-mode-1": { icon: "keyboard", background: D, color: W },
};

export const RUNTIME_SAMPLE_VIEWS: Readonly<Record<string, KeyView>> = {
  "mute-speaking": { icon: "mic", background: COLORS.active, color: W },
  "voice-channel-connecting": { icon: "volume-2", background: COLORS.connecting, color: W },
  "voice-channel-title": { icon: "volume-2", background: COLORS.active, color: W, title: "Голос 1" },
  "text-channel-announcement": { icon: "megaphone", background: D, color: W },
  "soundboard-title": { icon: "drum", background: D, color: W, title: "Звук 1" },
  "status-idle": { icon: "moon", background: COLORS.bgStatus, color: COLORS.status.idle },
  "status-dnd": { icon: "circle-minus", background: COLORS.bgStatus, color: COLORS.status.dnd },
  "status-invisible": { icon: "circle", background: COLORS.bgStatus, color: COLORS.status.invisible },
  "volume-title": { icon: "mic", background: D, color: W, title: "120 %" },
  "dimmed-camera": dimmedView("video-off"),
  "disconnected-mute": disconnectedView("mic"),
};
