import streamDeck, {
  SingletonAction,
  type DialDownEvent,
  type DialRotateEvent,
  type DialUpEvent,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  type PropertyInspectorDidAppearEvent,
  type PropertyInspectorDidDisappearEvent,
  type SendToPluginEvent,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { ActionRuntime, PiBridge, PiReply } from "@lolka-streamdeck/core";
import { ElgatoHostKey } from "./host-key";

type Settings = Record<string, never>;
type JsonValue = Parameters<typeof streamDeck.ui.sendToPropertyInspector>[0];

export class LolkaAction extends SingletonAction<Settings> {
  override readonly manifestId: string;

  constructor(
    manifestId: string,
    private readonly suffix: string,
    private readonly runtime: ActionRuntime,
    private readonly bridge: PiBridge,
  ) {
    super();
    this.manifestId = manifestId;
  }

  override onWillAppear(ev: WillAppearEvent<Settings>): void {
    this.runtime.appear(ev.action.id, this.suffix, new ElgatoHostKey(ev.action as never), {
      controller: ev.payload.controller === "Encoder" ? "dial" : "key",
      settings: ev.payload.settings,
      isInMultiAction: ev.payload.isInMultiAction,
    });
  }

  override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
    this.runtime.disappear(ev.action.id);
  }

  override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): void {
    this.runtime.settingsChanged(ev.action.id, ev.payload.settings);
  }

  override onKeyDown(ev: KeyDownEvent<Settings>): void {
    this.runtime.keyDown(ev.action.id, { isInMultiAction: ev.payload.isInMultiAction });
  }

  override onKeyUp(ev: KeyUpEvent<Settings>): void {
    const desired = "userDesiredState" in ev.payload ? ev.payload.userDesiredState : undefined;
    this.runtime.keyUp(ev.action.id, {
      isInMultiAction: ev.payload.isInMultiAction,
      userDesiredState: desired === 0 || desired === 1 ? desired : undefined,
    });
  }

  override onDialRotate(ev: DialRotateEvent<Settings>): void {
    this.runtime.dialRotate(ev.action.id, { ticks: ev.payload.ticks, pressed: ev.payload.pressed });
  }

  override onDialDown(ev: DialDownEvent<Settings>): void {
    this.runtime.dialDown(ev.action.id);
  }

  override onDialUp(ev: DialUpEvent<Settings>): void {
    this.runtime.dialUp(ev.action.id);
  }

  private readonly watchers = new Map<string, () => void>();

  private reply = (message: PiReply): void => {
    void streamDeck.ui.sendToPropertyInspector(message as unknown as JsonValue).catch(() => undefined);
  };

  override onPropertyInspectorDidAppear(ev: PropertyInspectorDidAppearEvent<Settings>): void {
    this.watchers.get(ev.action.id)?.();
    this.watchers.set(ev.action.id, this.bridge.watch(this.reply));
  }

  override onPropertyInspectorDidDisappear(ev: PropertyInspectorDidDisappearEvent<Settings>): void {
    this.watchers.get(ev.action.id)?.();
    this.watchers.delete(ev.action.id);
  }

  override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, Settings>): Promise<void> {
    await this.bridge.handle(ev.payload, this.reply);
  }

  override onTouchTap(ev: TouchTapEvent<Settings>): void {
    this.runtime.touchTap(ev.action.id, { hold: ev.payload.hold });
  }
}
