import type { ConnectionManager } from "../rpc/manager";
import type { Timers } from "../host/host";

export const REVERT_TTL_MS = 30_000;

interface Pending {
  send: () => void;
  expiresAt: number | null;
}

export class RevertQueue {
  private readonly pending = new Map<string, Pending>();
  private readonly stop: () => void;

  constructor(
    private readonly manager: ConnectionManager,
    private readonly timers: Timers,
    private readonly ttlMs: number = REVERT_TTL_MS,
  ) {
    this.stop = manager.store.subscribe((state) => {
      if (state.connection === "connected") this.flush();
    });
  }

  get size(): number {
    return this.pending.size;
  }

  schedule(id: string, send: () => void, turnsOn: boolean): void {
    if (this.manager.isConnected) {
      this.pending.delete(id);
      send();
      return;
    }
    this.pending.set(id, { send, expiresAt: turnsOn ? this.timers.now() + this.ttlMs : null });
  }

  clear(): void {
    this.pending.clear();
  }

  cancel(id: string): void {
    this.pending.delete(id);
  }

  private flush(): void {
    const now = this.timers.now();
    const due = [...this.pending.entries()];
    this.pending.clear();
    for (const [, item] of due) if (item.expiresAt === null || item.expiresAt >= now) item.send();
  }

  dispose(): void {
    this.stop();
    this.pending.clear();
  }
}
