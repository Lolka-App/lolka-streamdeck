import type { KeyDisplay } from "../host/host";
import type { IconName } from "../render/icon-names";
import type { RpcState } from "../state/store";
import { ActionController, type KeyEvent } from "./base";
import { Press } from "./press";
import { dynamicDisplay, stateDisplay, stringSetting } from "./views";
import { COLORS } from "../render/palette";

function notInVoice(state: RpcState): boolean {
  return state.channel === null;
}

export class CameraAction extends ActionController {
  readonly suffix = "camera";
  protected readonly icon: IconName = "video-off";
  protected override readonly requires = ["TOGGLE_VIDEO"] as const;

  protected override isDimmed(state: RpcState): boolean {
    return notInVoice(state);
  }

  protected display(state: RpcState): KeyDisplay {
    return state.video ? stateDisplay("camera-1", 1) : stateDisplay("camera-0", 0);
  }

  override keyUp(event: KeyEvent): void {
    if (!this.canAct()) return;
    const on = this.state.video === true;
    if (event.isInMultiAction && event.userDesiredState !== undefined && (event.userDesiredState === 1) === on) return;
    void this.call("TOGGLE_VIDEO", {});
  }
}

export class ScreenshareAction extends ActionController {
  readonly suffix = "screenshare";
  protected readonly icon: IconName = "monitor-off";
  protected override readonly requires = ["TOGGLE_SCREENSHARE"] as const;
  private readonly press = new Press(this.timers, this.holdMs);

  protected override isDimmed(state: RpcState): boolean {
    return notInVoice(state);
  }

  protected display(state: RpcState): KeyDisplay {
    return state.screenshare ? stateDisplay("screenshare-1", 1) : stateDisplay("screenshare-0", 0);
  }

  private toggle(event: KeyEvent): void {
    const on = this.state.screenshare === true;
    if (event.isInMultiAction && event.userDesiredState !== undefined && (event.userDesiredState === 1) === on) return;
    void this.call("TOGGLE_SCREENSHARE", {});
  }

  override keyDown(event: KeyEvent): void {
    if (event.isInMultiAction) return;
    if (!this.canAct()) return;
    const hasPicker = this.manager.store.supports("lolka.OPEN_SCREENSHARE_PICKER");
    this.press.start(hasPicker ? () => void this.call("lolka.OPEN_SCREENSHARE_PICKER", {}) : undefined);
  }

  override keyUp(event: KeyEvent): void {
    if (event.isInMultiAction) {
      if (this.canAct()) this.toggle(event);
      return;
    }
    const { held, hadStart } = this.press.end();
    if (!hadStart) return;
    const pickerFired = held && this.manager.store.supports("lolka.OPEN_SCREENSHARE_PICKER");
    if (!pickerFired) this.toggle(event);
  }

  protected override onDisappear(): void {
    this.press.cancel();
  }
}

export class SoundboardAction extends ActionController {
  readonly suffix = "soundboard";
  protected readonly icon: IconName = "drum";
  protected override readonly requires = ["PLAY_SOUNDBOARD_SOUND"] as const;

  protected override isDimmed(state: RpcState): boolean {
    return notInVoice(state) || stringSetting(this.settings, "soundId") === undefined;
  }

  protected override dimmedTitle(): string | undefined {
    return stringSetting(this.settings, "soundName");
  }

  protected display(): KeyDisplay {
    const title = stringSetting(this.settings, "soundName");
    if (title === undefined) return stateDisplay("soundboard-0", 0);
    return dynamicDisplay(0, { icon: "drum", background: COLORS.bgDefault, color: COLORS.icon, title });
  }

  override keyUp(): void {
    if (!this.canAct()) return;
    const soundId = stringSetting(this.settings, "soundId");
    if (soundId === undefined) return;
    void this.call("PLAY_SOUNDBOARD_SOUND", { sound_id: soundId, guild_id: stringSetting(this.settings, "guildId") ?? "0" });
  }
}
