import type { MockRpcOptions, MockRpcServer } from "@lolka-streamdeck/mock-rpc";
import {
  ActionRuntime,
  noopLogger,
  realTimers,
  type AppearInfo,
  type ConnectionManager,
  type DialView,
  type HostKey,
  type StateIndex,
} from "@lolka-streamdeck/core";
import { createRig, sleep, waitFor } from "./helpers";

export const HOLD_MS = 120;

export class FakeKey implements HostKey {
  states: StateIndex[] = [];
  images: Array<string | null> = [];
  dials: DialView[] = [];
  alerts = 0;
  oks = 0;
  saved: Record<string, unknown>[] = [];

  constructor(readonly context: string) {}

  setState(state: StateIndex): void {
    this.states.push(state);
  }
  setImage(svg: string | null): void {
    this.images.push(svg);
  }
  setDialView(view: DialView): void {
    this.dials.push(view);
  }
  showAlert(): void {
    this.alerts++;
  }
  showOk(): void {
    this.oks++;
  }
  setSettings(settings: Record<string, unknown>): void {
    this.saved.push(settings);
  }

  get state(): StateIndex | undefined {
    return this.states[this.states.length - 1];
  }
  get image(): string | null | undefined {
    return this.images[this.images.length - 1];
  }
  get dial(): DialView | undefined {
    return this.dials[this.dials.length - 1];
  }
  get background(): string | undefined {
    return /<rect[^>]*fill="(#[0-9a-f]{6})"/.exec(this.image ?? "")?.[1];
  }
  get iconColor(): string | undefined {
    return /<g [^>]*stroke="(#[0-9a-f]{6})"/.exec(this.image ?? "")?.[1];
  }
}

export interface ActionRig {
  mock: MockRpcServer;
  manager: ConnectionManager;
  runtime: ActionRuntime;
  add(raw: string, settings?: Record<string, unknown>, info?: Partial<AppearInfo>): FakeKey;
  connected(): Promise<void>;
  cleanup(): Promise<void>;
}

let counter = 0;

export async function actionRig(mockOptions: MockRpcOptions = {}, connect = true): Promise<ActionRig> {
  const t = createRig();
  const mock = await t.mock(mockOptions);
  const manager = t.manager([mock.listenPort]);
  const runtime = new ActionRuntime({
    manager,
    timers: realTimers,
    log: noopLogger,
    holdMs: HOLD_MS,
    renderer: { explicitImages: false },
  });
  const rig: ActionRig = {
    mock,
    manager,
    runtime,
    add(raw, settings = {}, info = {}) {
      const key = new FakeKey(`ctx${counter++}`);
      runtime.appear(key.context, raw, key, { controller: "key", settings, ...info });
      return key;
    },
    async connected() {
      await waitFor(() => manager.isConnected, 3000, "подключение");
    },
    async cleanup() {
      runtime.dispose();
      await t.cleanup();
    },
  };
  if (connect) {
    manager.start();
    await rig.connected();
  }
  return rig;
}

export { sleep, waitFor };
