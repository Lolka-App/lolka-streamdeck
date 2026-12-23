import type { ConnectionManager } from "../rpc/manager";
import { RpcNotConnectedError, RpcRequestError } from "../rpc/errors";
import type { ChannelEventName } from "../rpc/subscriptions";
import type { RpcCommandMap, RpcCommandName } from "../rpc/types";
import type { RpcState } from "../state/store";
import type { Controller, HostKey, KeyDisplay, Timers } from "../host/host";
import { KeyRenderer, type KeyRendererOptions } from "../host/key-renderer";
import { COLORS } from "../render/palette";
import type { DialView } from "../render/dial-svg";
import type { IconName } from "../render/icon-names";
import { disconnectedView, dimmedView } from "../render/static-images";
import type { Logger } from "../util/logger";
import type { RevertQueue } from "./revert-queue";

export type Settings = Record<string, unknown>;

export interface ActionDeps {
  manager: ConnectionManager;
  reverts: RevertQueue;
  timers: Timers;
  log: Logger;
  holdMs: number;
  renderer: KeyRendererOptions;
}

export interface AppearInfo {
  controller: Controller;
  settings: Settings;
  isInMultiAction?: boolean;
}

export interface KeyEvent {
  isInMultiAction?: boolean;
  userDesiredState?: 0 | 1;
}

export interface DialRotateEvent {
  ticks: number;
  pressed: boolean;
}

export interface TouchTapEvent {
  hold: boolean;
}

export abstract class ActionController {
  abstract readonly suffix: string;
  protected abstract readonly icon: IconName | ((settings: Settings) => IconName);
  protected readonly requires: readonly RpcCommandName[] = [];
  protected readonly channelEvents: readonly ChannelEventName[] = [];

  protected settings: Settings;
  protected controller: Controller;
  protected readonly manager: ConnectionManager;
  protected readonly timers: Timers;
  protected readonly log: Logger;
  protected readonly holdMs: number;
  private readonly renderer: KeyRenderer;
  private unsubscribe: (() => void) | null = null;
  private release: (() => void) | null = null;
  private visible = false;

  constructor(
    protected readonly key: HostKey,
    info: AppearInfo,
    protected readonly deps: ActionDeps,
  ) {
    this.settings = info.settings;
    this.controller = info.controller;
    this.manager = deps.manager;
    this.timers = deps.timers;
    this.log = deps.log;
    this.holdMs = deps.holdMs;
    this.renderer = new KeyRenderer(key, deps.timers, deps.renderer);
  }

  protected get state(): RpcState {
    return this.manager.store.state;
  }

  protected abstract display(state: RpcState): KeyDisplay;
  protected dialView(_state: RpcState): DialView | null {
    return null;
  }
  protected isDimmed(_state: RpcState): boolean {
    return false;
  }
  protected dimmedTitle(_state: RpcState): string | undefined {
    return undefined;
  }
  protected dimmedDial(_state: RpcState): DialView {
    return { ...this.disconnectedDial(), background: COLORS.bgDefault };
  }

  protected get baseIcon(): IconName {
    return typeof this.icon === "function" ? this.icon(this.settings) : this.icon;
  }

  protected get isReady(): boolean {
    return this.manager.connection === "connected" && this.manager.store.supportsAll(this.requires);
  }

  appear(): void {
    this.visible = true;
    this.unsubscribe = this.manager.store.subscribe(() => this.refresh());
    if (this.channelEvents.length > 0) {
      this.release = this.manager.retainChannelEvents(`${this.suffix}:${this.key.context}`, this.channelEvents);
    }
    this.onAppear();
    this.refresh();
  }

  disappear(): void {
    this.visible = false;
    this.unsubscribe?.();
    this.release?.();
    this.unsubscribe = null;
    this.release = null;
    this.onDisappear();
    this.renderer.dispose();
  }

  settingsChanged(settings: Settings): void {
    this.settings = settings;
    this.onSettings();
    this.refresh();
  }

  protected onAppear(): void {}
  protected onDisappear(): void {
    this.releaseHold();
  }
  protected onSettings(): void {}

  protected refresh(): void {
    if (!this.visible) return;
    const dial = this.controller === "dial";
    if (!this.isReady) {
      if (dial) this.renderer.applyDial(this.disconnectedDial());
      else this.renderer.apply({ state: 0, view: disconnectedView(this.baseIcon, this.isFilledIcon()), special: true });
      return;
    }
    const state = this.state;
    if (this.isDimmed(state)) {
      if (dial) {
        this.renderer.applyDial(this.dimmedDial(state));
      } else {
        const view = { ...dimmedView(this.baseIcon, this.isFilledIcon()), title: this.dimmedTitle(state) };
        this.renderer.apply({ state: 0, view, special: true });
      }
      return;
    }
    if (dial) {
      const view = this.dialView(state);
      if (view) this.renderer.applyDial(view);
    } else {
      this.renderer.apply(this.display(state));
    }
  }

  protected isFilledIcon(): boolean {
    return false;
  }

  protected disconnectedDial(): DialView {
    return { icon: this.baseIcon, title: "", value: "", ratio: 0, color: COLORS.muted, background: COLORS.bgOff };
  }

  keyDown(_event: KeyEvent): void {}
  keyUp(_event: KeyEvent): void {}
  dialRotate(_event: DialRotateEvent): void {}
  dialDown(): void {}
  dialUp(): void {}
  touchTap(_event: TouchTapEvent): void {}

  connectionLost(): void {
    this.releaseHold();
  }

  releaseHold(): void {}

  protected canAct(): boolean {
    if (!this.isReady) {
      this.key.showAlert();
      this.manager.nudge();
      return false;
    }
    if (this.isDimmed(this.state)) {
      this.key.showAlert();
      return false;
    }
    return true;
  }

  protected async call<C extends RpcCommandName>(
    cmd: C,
    args: RpcCommandMap[C]["args"],
  ): Promise<RpcCommandMap[C]["data"] | undefined> {
    try {
      return await this.manager.request(cmd, args);
    } catch (error) {
      this.fail(cmd, error);
      return undefined;
    }
  }

  protected quiet<C extends RpcCommandName>(cmd: C, args: RpcCommandMap[C]["args"]): void {
    this.manager.request(cmd, args).catch(() => undefined);
  }

  protected fail(cmd: string, error: unknown): void {
    if (error instanceof RpcRequestError) this.log.warn(`${cmd}: ошибка ${error.code}`);
    else if (error instanceof RpcNotConnectedError) this.manager.nudge();
    else this.log.warn(`${cmd}: ${String(error)}`);
    this.key.showAlert();
  }
}
