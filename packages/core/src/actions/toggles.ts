import type { IconName } from "../render/icon-names";
import type { RpcState } from "../state/store";
import { COLORS } from "../render/palette";
import { ActionController, type KeyEvent } from "./base";
import { Press } from "./press";
import { dynamicDisplay, stateDisplay } from "./views";
import type { KeyDisplay } from "../host/host";

abstract class SettingToggle extends ActionController {
  protected abstract readonly field: "mute" | "deaf";
  private readonly press = new Press(this.timers, this.holdMs);
  private before: boolean | null = null;

  protected get current(): boolean {
    return this.state.voiceSettings?.[this.field] ?? false;
  }

  private set(value: boolean): void {
    void this.call("SET_VOICE_SETTINGS", { [this.field]: value });
  }

  override keyDown(event: KeyEvent): void {
    if (event.isInMultiAction) return;
    if (!this.canAct()) return;
    this.deps.reverts.cancel(this.revertId);
    this.before = this.current;
    this.press.start();
    this.set(!this.before);
  }

  override keyUp(event: KeyEvent): void {
    if (event.isInMultiAction) {
      if (!this.canAct()) return;
      const desired = event.userDesiredState;
      this.set(desired === undefined ? !this.current : desired === 1);
      return;
    }
    const { held, hadStart } = this.press.end();
    if (!hadStart) return;
    if (held && this.before !== null) this.set(this.before);
    this.before = null;
  }

  private get revertId(): string {
    return `${this.suffix}:${this.key.context}`;
  }

  override releaseHold(): void {
    const { held, hadStart } = this.press.end();
    const before = this.before;
    this.before = null;
    if (!hadStart || !held || before === null) return;
    this.deps.reverts.schedule(this.revertId, () => this.quiet("SET_VOICE_SETTINGS", { [this.field]: before }), before === false);
  }
}

export class MuteAction extends SettingToggle {
  readonly suffix = "mute";
  protected readonly icon: IconName = "mic";
  protected readonly field = "mute";
  protected override readonly channelEvents = ["SPEAKING_START", "SPEAKING_STOP"] as const;

  protected display(state: RpcState): KeyDisplay {
    if (state.voiceSettings?.mute) return stateDisplay("mute-1", 1);
    const self = state.selfUserId;
    if (self !== null && state.speaking.has(self)) {
      return dynamicDisplay(0, { icon: "mic", background: COLORS.active, color: COLORS.icon });
    }
    return stateDisplay("mute-0", 0);
  }
}

export class DeafenAction extends SettingToggle {
  readonly suffix = "deafen";
  protected readonly icon: IconName = "headphones";
  protected readonly field = "deaf";

  protected display(state: RpcState): KeyDisplay {
    return state.voiceSettings?.deaf ? stateDisplay("deafen-1", 1) : stateDisplay("deafen-0", 0);
  }
}
