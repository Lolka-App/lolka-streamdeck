import type { Timers } from "../host/host";

export const DIAL_MIN_INTERVAL_MS = 50;
export const DIAL_ECHO_WINDOW_MS = 300;

export class Coalescer<T> {
  private latest: { value: T } | null = null;
  private lastSentAt = -Infinity;
  private timer: unknown = null;

  constructor(
    private readonly timers: Timers,
    private readonly send: (value: T) => void,
    private readonly intervalMs: number = DIAL_MIN_INTERVAL_MS,
  ) {}

  push(value: T): void {
    this.latest = { value };
    if (this.timer !== null) return;
    const wait = this.lastSentAt + this.intervalMs - this.timers.now();
    if (wait <= 0) this.flush();
    else this.timer = this.timers.setTimeout(() => this.flush(), wait);
  }

  private flush(): void {
    this.timer = null;
    const item = this.latest;
    this.latest = null;
    if (!item) return;
    this.lastSentAt = this.timers.now();
    this.send(item.value);
  }

  dispose(): void {
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.latest = null;
  }
}

export class OptimisticValue {
  private value: number | null = null;
  private lastTurnAt = -Infinity;

  constructor(private readonly timers: Timers) {}

  set(value: number): void {
    this.value = value;
    this.lastTurnAt = this.timers.now();
  }

  get active(): boolean {
    return this.value !== null && this.timers.now() - this.lastTurnAt < DIAL_ECHO_WINDOW_MS;
  }

  resolve(fromServer: number): number {
    return this.active && this.value !== null ? this.value : fromServer;
  }

  clear(): void {
    this.value = null;
  }
}
