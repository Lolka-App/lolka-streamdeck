import type { Timers } from "../host/host";
import { Press } from "./press";
import { Coalescer, DIAL_ECHO_WINDOW_MS, OptimisticValue } from "./throttle";

export interface DialDisplayHooks {
  send(value: number): void;
  refresh(): void;
}

export class DialControl {
  private readonly optimistic: OptimisticValue;
  private readonly coalescer: Coalescer<number>;
  private readonly press: Press;
  private settleTimer: unknown = null;

  constructor(
    private readonly timers: Timers,
    holdMs: number,
    private readonly hooks: DialDisplayHooks,
  ) {
    this.optimistic = new OptimisticValue(timers);
    this.coalescer = new Coalescer<number>(timers, (value) => hooks.send(value));
    this.press = new Press(timers, holdMs);
  }

  resolve(fromServer: number): number {
    return this.optimistic.resolve(fromServer);
  }

  setValue(value: number): void {
    this.optimistic.set(value);
    this.coalescer.push(value);
    this.hooks.refresh();
    if (this.settleTimer !== null) this.timers.clearTimeout(this.settleTimer);
    this.settleTimer = this.timers.setTimeout(() => {
      this.settleTimer = null;
      this.hooks.refresh();
    }, DIAL_ECHO_WINDOW_MS + 10);
  }

  pressStart(onHold: () => void): void {
    this.press.start(onHold);
  }

  cancelPress(): void {
    this.press.cancel();
  }

  pressEnd(): { held: boolean; hadStart: boolean } {
    return this.press.end();
  }

  dispose(): void {
    this.coalescer.dispose();
    this.press.cancel();
    if (this.settleTimer !== null) this.timers.clearTimeout(this.settleTimer);
    this.settleTimer = null;
  }
}
