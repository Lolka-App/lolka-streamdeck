import type { KeyDisplay } from "../host/host";
import type { IconName } from "../render/icon-names";
import { COLORS } from "../render/palette";
import type { RpcState } from "../state/store";
import { ChannelType } from "../rpc/types";
import { ActionController, type KeyEvent } from "./base";
import { Press } from "./press";
import { dynamicDisplay, stateDisplay, stringSetting } from "./views";

export class LeaveAction extends ActionController {
  readonly suffix = "leave";
  protected readonly icon: IconName = "phone-off";
  protected override readonly requires = ["SELECT_VOICE_CHANNEL"] as const;

  protected override isDimmed(state: RpcState): boolean {
    return state.channel === null;
  }

  protected display(): KeyDisplay {
    return stateDisplay("leave-0", 0);
  }

  override keyUp(): void {
    if (!this.canAct()) return;
    void this.call("SELECT_VOICE_CHANNEL", { channel_id: null });
  }
}

const CONNECTING = new Set(["CONNECTING", "ICE_CHECKING", "VOICE_CONNECTING"]);

export class VoiceChannelAction extends ActionController {
  readonly suffix = "voice-channel";
  protected readonly icon: IconName = "volume-2";
  protected override readonly requires = ["SELECT_VOICE_CHANNEL"] as const;
  private readonly press = new Press(this.timers, this.holdMs);

  private get channelId(): string | undefined {
    return stringSetting(this.settings, "channelId");
  }

  protected display(state: RpcState): KeyDisplay {
    const id = this.channelId;
    const title = stringSetting(this.settings, "channelName");
    if (id === undefined) return stateDisplay("voice-channel-0", 0);
    const here = state.channel?.id === id;
    const connecting = here && state.voiceConnection !== null && CONNECTING.has(state.voiceConnection.state);
    const background = connecting ? COLORS.connecting : here ? COLORS.active : COLORS.bgDefault;
    return dynamicDisplay(here ? 1 : 0, { icon: "volume-2", background, color: COLORS.icon, title });
  }

  override keyDown(event: KeyEvent): void {
    if (event.isInMultiAction) return;
    if (!this.canAct()) return;
    const id = this.channelId;
    if (id === undefined) {
      this.key.showAlert();
      return;
    }
    this.press.start(() => void this.call("SELECT_VOICE_CHANNEL", { channel_id: id, force: true, navigate: true }));
  }

  override keyUp(event: KeyEvent): void {
    const id = this.channelId;
    if (!event.isInMultiAction) {
      const { held, hadStart } = this.press.end();
      if (!hadStart || held) return;
    } else if (!this.canAct()) {
      return;
    }
    if (id === undefined) return;
    const inside = this.state.channel?.id === id;
    if (event.isInMultiAction && event.userDesiredState !== undefined) {
      if ((event.userDesiredState === 1) === inside) return;
      if (event.userDesiredState === 1) void this.call("SELECT_VOICE_CHANNEL", { channel_id: id, force: true });
      else void this.call("SELECT_VOICE_CHANNEL", { channel_id: null });
      return;
    }
    if (inside) void this.call("SELECT_VOICE_CHANNEL", { channel_id: null });
    else void this.call("SELECT_VOICE_CHANNEL", { channel_id: id, force: true });
  }

  protected override onDisappear(): void {
    this.press.cancel();
  }
}

export class TextChannelAction extends ActionController {
  readonly suffix = "text-channel";
  protected readonly icon = (settings: Record<string, unknown>): IconName =>
    settings.channelType === ChannelType.ANNOUNCEMENT ? "megaphone" : "hash";
  protected override readonly requires = ["SELECT_TEXT_CHANNEL"] as const;

  protected display(): KeyDisplay {
    const title = stringSetting(this.settings, "channelName");
    if (title === undefined && this.baseIcon === "hash") return stateDisplay("text-channel-0", 0);
    return dynamicDisplay(0, { icon: this.baseIcon, background: COLORS.bgDefault, color: COLORS.icon, title });
  }

  override keyUp(): void {
    if (!this.canAct()) return;
    const id = stringSetting(this.settings, "channelId");
    if (id === undefined) {
      this.key.showAlert();
      return;
    }
    void this.call("SELECT_TEXT_CHANNEL", { channel_id: id });
  }
}
