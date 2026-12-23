import type { DialDisplayHooks } from "./dial-support";
import type { KeyDisplay } from "../host/host";
import type { DialView } from "../render/dial-svg";
import type { IconName } from "../render/icon-names";
import { COLORS } from "../render/palette";
import { viewTexts } from "../strings.ru";
import type { RpcState } from "../state/store";
import { ActionController, type DialRotateEvent, type KeyEvent, type Settings, type TouchTapEvent } from "./base";
import { DialControl } from "./dial-support";
import { clamp, dynamicDisplay, numberSetting, stringSetting } from "./views";

const MAX_VOLUME = 200;
const DEFAULT_STEP = 5;

type KeyAction = "set" | "up" | "down" | "mute";

function keyActionSetting(settings: Settings, allowed: readonly KeyAction[]): KeyAction {
  return allowed.find((a) => a === settings.keyAction) ?? allowed[0] ?? "set";
}

function nextKeyVolume(action: KeyAction, current: number, settings: Settings): number {
  const step = numberSetting(settings, "step", DEFAULT_STEP);
  if (action === "up") return clamp(current + step, 0, MAX_VOLUME);
  if (action === "down") return clamp(current - step, 0, MAX_VOLUME);
  return clamp(numberSetting(settings, "value", 100), 0, MAX_VOLUME);
}

type Target = "input" | "output";

function targetSetting(settings: Settings): Target {
  return settings.target === "output" ? "output" : "input";
}

export class VolumeAction extends ActionController {
  readonly suffix = "volume";
  protected readonly icon = (settings: Settings): IconName => (targetSetting(settings) === "output" ? "headphones" : "mic");
  private readonly dial = new DialControl(this.timers, this.holdMs, {
    send: (value) => void this.call("SET_VOICE_SETTINGS", { [this.target]: { volume: value } }),
    refresh: () => this.refresh(),
  } satisfies DialDisplayHooks);

  private get target(): Target {
    return targetSetting(this.settings);
  }

  private muted(state: RpcState): boolean {
    const vs = state.voiceSettings;
    if (!vs) return false;
    return this.target === "output" ? vs.deaf : vs.mute;
  }

  private volume(state: RpcState): number {
    return this.dial.resolve(state.voiceSettings?.[this.target].volume ?? 100);
  }

  private offIcon(): IconName {
    return this.target === "output" ? "headphone-off" : "mic-off";
  }

  protected display(state: RpcState): KeyDisplay {
    const muted = this.muted(state);
    return dynamicDisplay(muted ? 1 : 0, {
      icon: muted ? this.offIcon() : this.baseIcon,
      background: muted ? COLORS.danger : COLORS.bgDefault,
      color: COLORS.icon,
      title: `${this.volume(state)} %`,
    });
  }

  protected override dialView(state: RpcState): DialView {
    const muted = this.muted(state);
    const volume = this.volume(state);
    return {
      icon: muted ? this.offIcon() : this.baseIcon,
      title: this.target === "output" ? viewTexts.sound : viewTexts.microphone,
      value: muted ? viewTexts.off : `${volume} %`,
      ratio: muted ? 0 : volume / MAX_VOLUME,
      color: muted ? COLORS.danger : COLORS.active,
    };
  }

  private toggleMuted(): void {
    const field = this.target === "output" ? "deaf" : "mute";
    void this.call("SET_VOICE_SETTINGS", { [field]: !this.muted(this.state) });
  }

  override keyUp(): void {
    if (!this.canAct()) return;
    const volume = this.volume(this.state);
    this.dial.setValue(nextKeyVolume(keyActionSetting(this.settings, ["set", "up", "down"]), volume, this.settings));
  }

  override dialRotate(event: DialRotateEvent): void {
    if (!this.canAct()) return;
    if (event.pressed) this.dial.cancelPress();
    const step = event.pressed ? 1 : numberSetting(this.settings, "step", DEFAULT_STEP);
    this.dial.setValue(clamp(this.volume(this.state) + event.ticks * step, 0, MAX_VOLUME));
  }

  override dialDown(): void {
    if (!this.canAct()) return;
    this.dial.pressStart(() => this.dial.setValue(100));
  }

  override dialUp(): void {
    const { held, hadStart } = this.dial.pressEnd();
    if (hadStart && !held) this.toggleMuted();
  }

  override touchTap(event: TouchTapEvent): void {
    if (!this.canAct()) return;
    if (event.hold) this.dial.setValue(100);
    else this.toggleMuted();
  }

  protected override onDisappear(): void {
    this.dial.dispose();
  }
}

export class UserVolumeAction extends ActionController {
  readonly suffix = "user-volume";
  protected readonly icon: IconName = "user";
  protected override readonly requires = ["SET_USER_VOICE_SETTINGS"] as const;
  protected override readonly channelEvents = [
    "SPEAKING_START",
    "SPEAKING_STOP",
    "VOICE_STATE_CREATE",
    "VOICE_STATE_UPDATE",
    "VOICE_STATE_DELETE",
  ] as const;
  private previous: number | null = null;
  private readonly dial = new DialControl(this.timers, this.holdMs, {
    send: (value) => {
      const userId = this.userId;
      if (userId !== undefined) void this.call("SET_USER_VOICE_SETTINGS", { user_id: userId, volume: value });
    },
    refresh: () => this.refresh(),
  } satisfies DialDisplayHooks);

  private get userId(): string | undefined {
    return stringSetting(this.settings, "userId");
  }

  private get userName(): string {
    return stringSetting(this.settings, "userName") ?? viewTexts.user;
  }

  private entryVolume(state: RpcState): number | undefined {
    const id = this.userId;
    return id === undefined ? undefined : state.voiceStates.get(id)?.volume;
  }

  protected override isDimmed(state: RpcState): boolean {
    return this.entryVolume(state) === undefined;
  }

  protected override dimmedTitle(): string | undefined {
    return this.userId === undefined ? undefined : viewTexts.notInChannel;
  }

  protected override dimmedDial(): DialView {
    return {
      icon: "user",
      title: this.userName,
      value: this.userId === undefined ? viewTexts.pickUser : viewTexts.notInChannel,
      ratio: 0,
      color: COLORS.muted,
      background: COLORS.bgDefault,
    };
  }

  private volume(state: RpcState): number {
    return this.dial.resolve(this.entryVolume(state) ?? 100);
  }

  private speaking(state: RpcState): boolean {
    const id = this.userId;
    return id !== undefined && state.speaking.has(id);
  }

  protected display(state: RpcState): KeyDisplay {
    return dynamicDisplay(0, {
      icon: "user",
      background: this.speaking(state) ? COLORS.active : COLORS.bgDefault,
      color: COLORS.icon,
      title: `${this.volume(state)} %`,
    });
  }

  protected override dialView(state: RpcState): DialView {
    const volume = this.volume(state);
    return {
      icon: "user",
      title: this.userName,
      value: `${volume} %`,
      ratio: volume / MAX_VOLUME,
      color: this.speaking(state) ? COLORS.active : COLORS.icon,
    };
  }

  private toggleZero(): void {
    const current = this.volume(this.state);
    if (current > 0) {
      this.previous = current;
      this.dial.setValue(0);
    } else {
      this.dial.setValue(this.previous ?? 100);
    }
  }

  override keyUp(_event: KeyEvent): void {
    if (!this.canAct()) return;
    const action = keyActionSetting(this.settings, ["set", "up", "down", "mute"]);
    if (action === "mute") this.toggleZero();
    else this.dial.setValue(nextKeyVolume(action, this.volume(this.state), this.settings));
  }

  override dialRotate(event: DialRotateEvent): void {
    if (!this.canAct()) return;
    if (event.pressed) this.dial.cancelPress();
    const step = event.pressed ? 1 : numberSetting(this.settings, "step", DEFAULT_STEP);
    this.dial.setValue(clamp(this.volume(this.state) + event.ticks * step, 0, MAX_VOLUME));
  }

  override dialDown(): void {
    if (!this.canAct()) return;
    this.dial.pressStart(() => this.dial.setValue(100));
  }

  override dialUp(): void {
    const { held, hadStart } = this.dial.pressEnd();
    if (hadStart && !held) this.toggleZero();
  }

  override touchTap(event: TouchTapEvent): void {
    if (!this.canAct()) return;
    if (event.hold) this.dial.setValue(100);
    else this.toggleZero();
  }

  protected override onDisappear(): void {
    this.dial.dispose();
  }
}
