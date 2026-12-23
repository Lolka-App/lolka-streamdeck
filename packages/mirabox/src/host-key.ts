import {
  renderDialSvg,
  svgToDataUrl,
  type DialView,
  type HostKey,
  type StateIndex,
} from "@lolka-streamdeck/core";
import type { MiraboxClient } from "./protocol";

export class MiraboxHostKey implements HostKey {
  constructor(
    readonly context: string,
    private readonly client: MiraboxClient,
  ) {}

  setState(state: StateIndex): void {
    this.client.setState(this.context, state);
  }

  setImage(svg: string | null): void {
    if (svg === null) return;
    this.client.setImage(this.context, svgToDataUrl(svg));
  }

  setDialView(view: DialView): void {
    const size = this.client.sizes.get(this.context);
    if (!size) return;
    this.client.setImage(this.context, svgToDataUrl(renderDialSvg(view, size.width, size.height)));
  }

  showAlert(): void {
    this.client.showAlert(this.context);
  }

  showOk(): void {
    this.client.showOk(this.context);
  }

  setSettings(settings: Record<string, unknown>): void {
    this.client.setSettings(this.context, settings);
  }
}
