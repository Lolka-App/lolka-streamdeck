import type { KeyDisplay, StateIndex } from "../host/host";
import type { KeyView } from "../render/key-svg";
import { STATIC_STATE_VIEWS } from "../render/static-images";

export function stateDisplay(name: string, state: StateIndex): KeyDisplay {
  const view = STATIC_STATE_VIEWS[name];
  if (!view) throw new Error(`нет картинки состояния «${name}»`);
  return { state, view, special: false };
}

export function dynamicDisplay(state: StateIndex, view: KeyView): KeyDisplay {
  return { state, view, special: true };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function stringSetting(settings: Record<string, unknown>, name: string): string | undefined {
  const value = settings[name];
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function numberSetting(settings: Record<string, unknown>, name: string, fallback: number): number {
  const value = settings[name];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
