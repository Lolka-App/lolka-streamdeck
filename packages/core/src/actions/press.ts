import type { Timers } from "../host/host";

export class Press {
  private startedAt: number | null = null;
  private timer: unknown = null;
  private fired = false;
  private hasHoldHandler = false;

  constructor(
    private readonly timers: Timers,
    private readonly holdMs: number,
  ) {}

  get isDown(): boolean {
    return this.startedAt !== null;
  }

  start(onHold?: () => void): void {
    this.cancelTimer();
    this.startedAt = this.timers.now();
    this.fired = false;
    this.hasHoldHandler = onHold !== undefined;
    if (onHold) {
      this.timer = this.timers.setTimeout(() => {
        this.timer = null;
        this.fired = true;
        onHold();
      }, this.holdMs);
    }
  }

  end(): { held: boolean; hadStart: boolean } {
    const startedAt = this.startedAt;
    this.cancelTimer();
    this.startedAt = null;
    if (startedAt === null) return { held: false, hadStart: false };
    const held = this.hasHoldHandler ? this.fired : this.timers.now() - startedAt >= this.holdMs;
    return { held, hadStart: true };
  }

  cancel(): void {
    this.cancelTimer();
    this.startedAt = null;
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.timer = null;
  }
}
