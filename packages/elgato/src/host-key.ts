import type { DialAction, KeyAction } from "@elgato/streamdeck";
import { svgToDataUrl, renderIconSvg, type DialView, type HostKey, type StateIndex } from "@lolka-streamdeck/core";

export function dialFeedback(view: DialView): Record<string, unknown> {
  return {
    icon: svgToDataUrl(renderIconSvg(view.icon, view.color, 48)),
    title: view.title,
    value: view.value,
    indicator: { value: Math.round(Math.min(1, Math.max(0, view.ratio)) * 100), bar_fill_c: view.color },
  };
}

function ignore(error: unknown): void {
  void error;
}

export class ElgatoHostKey implements HostKey {
  constructor(private readonly action: KeyAction<never> | DialAction<never>) {}

  get context(): string {
    return this.action.id;
  }

  setState(state: StateIndex): void {
    if (this.action.isKey()) this.action.setState(state).catch(ignore);
  }

  setImage(svg: string | null): void {
    this.action.setImage(svg ?? undefined).catch(ignore);
  }

  setDialView(view: DialView): void {
    if (this.action.isDial()) this.action.setFeedback(dialFeedback(view) as never).catch(ignore);
  }

  showAlert(): void {
    this.action.showAlert().catch(ignore);
  }

  showOk(): void {
    if (this.action.isKey()) this.action.showOk().catch(ignore);
  }

  setSettings(settings: Record<string, unknown>): void {
    this.action.setSettings(settings as never).catch(ignore);
  }
}
