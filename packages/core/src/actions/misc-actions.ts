import type { KeyDisplay } from "../host/host";
import type { IconName } from "../render/icon-names";
import { COLORS, mix } from "../render/palette";
import type { RpcState } from "../state/store";
import { USER_STATUSES, USER_STATUS_DURATIONS, type UserStatus } from "../rpc/types";
import { ActionController, type KeyEvent, type Settings } from "./base";
import { dynamicDisplay, stateDisplay, stringSetting } from "./views";

const STATUS_ICONS: Record<UserStatus, IconName> = {
  online: "circle",
  idle: "moon",
  dnd: "circle-minus",
  invisible: "circle",
};

function statusSetting(settings: Settings): UserStatus {
  const value = settings.status;
  return USER_STATUSES.find((s) => s === value) ?? "online";
}

function durationSetting(settings: Settings): (typeof USER_STATUS_DURATIONS)[number] | null {
  const value = settings.durationMinutes;
  return USER_STATUS_DURATIONS.find((d) => d === value) ?? null;
}

export class StatusAction extends ActionController {
  readonly suffix = "status";
  protected readonly icon = (settings: Settings): IconName => STATUS_ICONS[statusSetting(settings)];
  protected override readonly requires = ["lolka.SET_USER_STATUS"] as const;

  protected override isFilledIcon(): boolean {
    return statusSetting(this.settings) === "online";
  }

  protected display(state: RpcState): KeyDisplay {
    const status = statusSetting(this.settings);
    const color = COLORS.status[status];
    const current = state.status === status;
    if (status === "online") return current ? stateDisplay("status-1", 1) : stateDisplay("status-0", 0);
    const icon = STATUS_ICONS[status];
    if (current) return dynamicDisplay(1, { icon, background: COLORS.bgStatus, color });
    return dynamicDisplay(0, { icon, background: COLORS.bgOff, color: mix(color, COLORS.bgOff, 0.45) });
  }

  override keyUp(event: KeyEvent): void {
    if (!this.canAct()) return;
    const status = statusSetting(this.settings);
    if (event.isInMultiAction && event.userDesiredState !== undefined) {
      const current = this.state.status === status;
      if ((event.userDesiredState === 1) === current) return;
      if (event.userDesiredState === 1) {
        void this.call("lolka.SET_USER_STATUS", { status, duration_minutes: durationSetting(this.settings) });
      } else {
        void this.call("lolka.SET_USER_STATUS", { status: "online", duration_minutes: null });
      }
      return;
    }
    if (this.state.status === status && this.settings.toggleBack === true && status !== "online") {
      void this.call("lolka.SET_USER_STATUS", { status: "online", duration_minutes: null });
      return;
    }
    void this.call("lolka.SET_USER_STATUS", { status, duration_minutes: durationSetting(this.settings) });
  }
}

type DeviceKind = "input" | "output";

function deviceKind(settings: Settings): DeviceKind {
  return settings.kind === "output" ? "output" : "input";
}

export class AudioDeviceAction extends ActionController {
  readonly suffix = "audio-device";
  protected readonly icon = (settings: Settings): IconName => (deviceKind(settings) === "output" ? "headphones" : "mic");

  private get deviceId(): string | undefined {
    return stringSetting(this.settings, "deviceId");
  }

  private isActive(state: RpcState): boolean {
    return state.voiceSettings?.[deviceKind(this.settings)].device_id === this.deviceId;
  }

  protected override isDimmed(state: RpcState): boolean {
    const id = this.deviceId;
    if (id === undefined) return true;
    return !state.voiceSettings?.[deviceKind(this.settings)].available_devices.some((d) => d.id === id);
  }

  protected override dimmedTitle(): string | undefined {
    return stringSetting(this.settings, "deviceName");
  }

  protected display(state: RpcState): KeyDisplay {
    const title = stringSetting(this.settings, "deviceName");
    const active = this.isActive(state);
    return dynamicDisplay(active ? 1 : 0, {
      icon: this.baseIcon,
      background: active ? COLORS.active : COLORS.bgDefault,
      color: COLORS.icon,
      title,
    });
  }

  override keyUp(): void {
    if (!this.canAct()) return;
    if (this.isActive(this.state)) {
      this.key.showOk();
      return;
    }
    const id = this.deviceId;
    if (id === undefined) return;
    void this.call("SET_VOICE_SETTINGS", { [deviceKind(this.settings)]: { device_id: id } });
  }
}

export class VoiceModeAction extends ActionController {
  readonly suffix = "voice-mode";
  protected readonly icon: IconName = "audio-lines";

  protected display(state: RpcState): KeyDisplay {
    return state.voiceSettings?.mode.type === "PUSH_TO_TALK" ? stateDisplay("voice-mode-1", 1) : stateDisplay("voice-mode-0", 0);
  }

  override keyUp(event: KeyEvent): void {
    if (!this.canAct()) return;
    const ptt = this.state.voiceSettings?.mode.type === "PUSH_TO_TALK";
    const wantPtt = event.isInMultiAction && event.userDesiredState !== undefined ? event.userDesiredState === 1 : !ptt;
    if (wantPtt === ptt) return;
    void this.call("SET_VOICE_SETTINGS", { mode: { type: wantPtt ? "PUSH_TO_TALK" : "VOICE_ACTIVITY" } });
  }
}
