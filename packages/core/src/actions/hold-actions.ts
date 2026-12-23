import type { KeyDisplay } from "../host/host";
import type { IconName } from "../render/icon-names";
import { COLORS } from "../render/palette";
import type { RpcState } from "../state/store";
import { ActionController } from "./base";
import { dynamicDisplay, stateDisplay } from "./views";

export class PttAction extends ActionController {
  readonly suffix = "ptt";
  protected readonly icon: IconName = "mic";
  protected override readonly requires = ["PUSH_TO_TALK"] as const;
  private held = false;
  private pressSent = false;

  protected override isDimmed(state: RpcState): boolean {
    return state.voiceSettings?.mode.type !== "PUSH_TO_TALK";
  }

  protected display(): KeyDisplay {
    if (this.held) return dynamicDisplay(1, { icon: "mic", background: COLORS.active, color: COLORS.icon });
    return stateDisplay("ptt-0", 0);
  }

  override keyDown(): void {
    if (!this.canAct()) return;
    this.held = true;
    this.pressSent = true;
    this.refresh();
    void this.call("PUSH_TO_TALK", { active: true }).then((result) => {
      if (result === undefined && this.held) {
        this.held = false;
        this.refresh();
      }
    });
  }

  override keyUp(): void {
    if (!this.pressSent) return;
    this.held = false;
    this.pressSent = false;
    this.refresh();
    void this.call("PUSH_TO_TALK", { active: false });
  }

  override releaseHold(): void {
    if (!this.pressSent) return;
    this.held = false;
    this.pressSent = false;
    this.refresh();
    this.quiet("PUSH_TO_TALK", { active: false });
  }
}

export class PushToMuteAction extends ActionController {
  readonly suffix = "push-to-mute";
  protected readonly icon: IconName = "mic-off";
  private held = false;
  private mutedByUs = false;

  private get native(): boolean {
    return this.manager.store.supports("lolka.PUSH_TO_MUTE");
  }

  protected override isDimmed(state: RpcState): boolean {
    return state.voiceSettings?.lolka.voice_mode === "ptt";
  }

  protected display(): KeyDisplay {
    if (this.held) return dynamicDisplay(1, { icon: "mic-off", background: COLORS.danger, color: COLORS.icon });
    return stateDisplay("push-to-mute-0", 0);
  }

  override keyDown(): void {
    if (!this.canAct()) return;
    this.deps.reverts.cancel(`${this.suffix}:${this.key.context}`);
    this.held = true;
    this.refresh();
    if (this.native) {
      void this.call("lolka.PUSH_TO_MUTE", { active: true });
    } else if (!this.state.voiceSettings?.mute) {
      this.mutedByUs = true;
      void this.call("SET_VOICE_SETTINGS", { mute: true });
    }
  }

  override keyUp(): void {
    if (this.held) this.releasePress(true);
  }

  override releaseHold(): void {
    if (this.held) this.releasePress(false);
  }

  private releasePress(report: boolean): void {
    this.held = false;
    this.refresh();
    if (this.native) {
      if (report) void this.call("lolka.PUSH_TO_MUTE", { active: false });
      else this.quiet("lolka.PUSH_TO_MUTE", { active: false });
    } else if (this.mutedByUs) {
      this.mutedByUs = false;
      if (report) void this.call("SET_VOICE_SETTINGS", { mute: false });
      else this.deps.reverts.schedule(`${this.suffix}:${this.key.context}`, () => this.quiet("SET_VOICE_SETTINGS", { mute: false }), true);
    }
  }
}
