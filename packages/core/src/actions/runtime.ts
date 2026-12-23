import { parseActionSuffix } from "../actions-table";
import type { HostKey } from "../host/host";
import type { ActionController, ActionDeps, AppearInfo, DialRotateEvent, KeyEvent, Settings, TouchTapEvent } from "./base";
import { RevertQueue } from "./revert-queue";
import { ACTION_FACTORIES } from "./registry";

export type RuntimeDeps = Omit<ActionDeps, "reverts">;

export class ActionRuntime {
  private readonly controllers = new Map<string, ActionController>();
  private readonly stopListening: () => void;
  private readonly deps: ActionDeps;
  private readonly reverts: RevertQueue;

  constructor(runtimeDeps: RuntimeDeps) {
    this.reverts = new RevertQueue(runtimeDeps.manager, runtimeDeps.timers);
    this.deps = { ...runtimeDeps, reverts: this.reverts };
    this.stopListening = runtimeDeps.manager.connectionLost.on((lost) => {
      for (const controller of this.controllers.values()) controller.connectionLost();
      if (lost.loggedOut) this.reverts.clear();
    });
  }

  get size(): number {
    return this.controllers.size;
  }

  get(context: string): ActionController | undefined {
    return this.controllers.get(context);
  }

  appear(context: string, rawSuffix: string, key: HostKey, info: AppearInfo): boolean {
    const parsed = parseActionSuffix(rawSuffix);
    if (!parsed) {
      this.deps.log.warn(`неизвестное действие ${rawSuffix}`);
      return false;
    }
    this.controllers.get(context)?.disappear();
    const controller = ACTION_FACTORIES[parsed.suffix](key, { ...info, controller: parsed.knob ? "dial" : info.controller }, this.deps);
    this.controllers.set(context, controller);
    controller.appear();
    return true;
  }

  disappear(context: string): void {
    const controller = this.controllers.get(context);
    if (!controller) return;
    this.controllers.delete(context);
    controller.disappear();
  }

  settingsChanged(context: string, settings: Settings): void {
    this.controllers.get(context)?.settingsChanged(settings);
  }

  keyDown(context: string, event: KeyEvent = {}): void {
    this.controllers.get(context)?.keyDown(event);
  }

  keyUp(context: string, event: KeyEvent = {}): void {
    this.controllers.get(context)?.keyUp(event);
  }

  dialRotate(context: string, event: DialRotateEvent): void {
    this.controllers.get(context)?.dialRotate(event);
  }

  dialDown(context: string): void {
    this.controllers.get(context)?.dialDown();
  }

  dialUp(context: string): void {
    this.controllers.get(context)?.dialUp();
  }

  touchTap(context: string, event: TouchTapEvent): void {
    this.controllers.get(context)?.touchTap(event);
  }

  systemDidWakeUp(): void {
    this.deps.manager.notifySystemWake();
    for (const controller of this.controllers.values()) controller.releaseHold();
  }

  applicationDidLaunch(): void {
    this.deps.manager.notifyApplicationLaunched();
  }

  applicationDidTerminate(): void {
    this.deps.manager.notifyApplicationTerminated();
  }

  dispose(): void {
    this.stopListening();
    this.reverts.dispose();
    for (const context of [...this.controllers.keys()]) this.disappear(context);
  }
}
