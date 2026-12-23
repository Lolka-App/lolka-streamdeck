import type { ActionSuffix } from "../render/static-images";
import type { ActionController, ActionDeps, AppearInfo } from "./base";
import type { HostKey } from "../host/host";
import { LeaveAction, TextChannelAction, VoiceChannelAction } from "./channel-actions";
import { PttAction, PushToMuteAction } from "./hold-actions";
import { CameraAction, ScreenshareAction, SoundboardAction } from "./media-actions";
import { AudioDeviceAction, StatusAction, VoiceModeAction } from "./misc-actions";
import { DeafenAction, MuteAction } from "./toggles";
import { UserVolumeAction, VolumeAction } from "./volume-actions";

type Factory = (key: HostKey, info: AppearInfo, deps: ActionDeps) => ActionController;

export const ACTION_FACTORIES: Readonly<Record<ActionSuffix, Factory>> = {
  mute: (k, i, d) => new MuteAction(k, i, d),
  deafen: (k, i, d) => new DeafenAction(k, i, d),
  ptt: (k, i, d) => new PttAction(k, i, d),
  "push-to-mute": (k, i, d) => new PushToMuteAction(k, i, d),
  camera: (k, i, d) => new CameraAction(k, i, d),
  screenshare: (k, i, d) => new ScreenshareAction(k, i, d),
  leave: (k, i, d) => new LeaveAction(k, i, d),
  "voice-channel": (k, i, d) => new VoiceChannelAction(k, i, d),
  "text-channel": (k, i, d) => new TextChannelAction(k, i, d),
  soundboard: (k, i, d) => new SoundboardAction(k, i, d),
  status: (k, i, d) => new StatusAction(k, i, d),
  volume: (k, i, d) => new VolumeAction(k, i, d),
  "user-volume": (k, i, d) => new UserVolumeAction(k, i, d),
  "audio-device": (k, i, d) => new AudioDeviceAction(k, i, d),
  "voice-mode": (k, i, d) => new VoiceModeAction(k, i, d),
};
