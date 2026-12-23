import { renderKeySvg } from "../render/key-svg";
import type { DialView } from "../render/dial-svg";
import type { HostKey, KeyDisplay, StateIndex, Timers } from "./host";

export const MIN_IMAGE_INTERVAL_MS = 100;

export interface KeyRendererOptions {
  explicitImages: boolean;
}

export class KeyRenderer {
  private appliedState: StateIndex | null = null;
  private appliedImage: string | null | undefined = undefined;
  private appliedDial: string | null = null;
  private lastDialAt = -Infinity;
  private pendingDial: DialView | null = null;
  private dialTimer: unknown = null;
  private lastImageAt = -Infinity;
  private pending: KeyDisplay | null = null;
  private timer: unknown = null;

  constructor(
    private readonly host: HostKey,
    private readonly timers: Timers,
    private readonly options: KeyRendererOptions,
  ) {}

  apply(display: KeyDisplay): void {
    const wantedImage = display.special || this.options.explicitImages ? renderKeySvg(display.view) : null;
    if (display.state !== this.appliedState) {
      this.host.setState(display.state);
      this.appliedState = display.state;
    }
    if (wantedImage === this.appliedImage) {
      this.pending = null;
      return;
    }
    const wait = this.lastImageAt + MIN_IMAGE_INTERVAL_MS - this.timers.now();
    if (wait > 0) {
      this.pending = display;
      if (this.timer === null) {
        this.timer = this.timers.setTimeout(() => {
          this.timer = null;
          const latest = this.pending;
          this.pending = null;
          if (latest) this.apply(latest);
        }, wait);
      }
      return;
    }
    this.host.setImage(wantedImage);
    this.appliedImage = wantedImage;
    this.lastImageAt = this.timers.now();
  }

  applyDial(view: DialView): void {
    const key = JSON.stringify(view);
    if (key === this.appliedDial) {
      this.pendingDial = null;
      return;
    }
    const wait = this.lastDialAt + MIN_IMAGE_INTERVAL_MS - this.timers.now();
    if (wait > 0) {
      this.pendingDial = view;
      if (this.dialTimer === null) {
        this.dialTimer = this.timers.setTimeout(() => {
          this.dialTimer = null;
          const latest = this.pendingDial;
          this.pendingDial = null;
          if (latest) this.applyDial(latest);
        }, wait);
      }
      return;
    }
    this.host.setDialView(view);
    this.appliedDial = key;
    this.lastDialAt = this.timers.now();
  }

  dispose(): void {
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    if (this.dialTimer !== null) this.timers.clearTimeout(this.dialTimer);
    this.timer = null;
    this.dialTimer = null;
    this.pending = null;
    this.pendingDial = null;
  }
}
