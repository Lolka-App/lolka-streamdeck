import type { DialView } from "../render/dial-svg";
import type { KeyView } from "../render/key-svg";

export type Controller = "key" | "dial";
export type StateIndex = 0 | 1;

export interface HostKey {
  readonly context: string;
  setState(state: StateIndex): void;
  setImage(svg: string | null): void;
  setDialView(view: DialView): void;
  showAlert(): void;
  showOk(): void;
  setSettings(settings: Record<string, unknown>): void;
}

export interface KeyDisplay {
  state: StateIndex;
  view: KeyView;
  special: boolean;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  now(): number;
}

export const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};
