import { WebSocket } from "ws";
import { PiClient } from "@lolka-streamdeck/pi/pi-client";
import type { FakeHost } from "@lolka-streamdeck/fake-host";

export function connectPi(
  host: FakeHost,
  prefix: string,
  suffix: string,
  context: string,
  options: { dial?: boolean; settings?: Record<string, unknown> } = {},
): { client: PiClient; messages: Array<Record<string, unknown>> } {
  (globalThis as { WebSocket: unknown }).WebSocket = WebSocket;
  const controller = options.dial ? (host.flavour === "elgato" ? "Encoder" : "Knob") : "Keypad";
  const client = new PiClient(
    String(host.port),
    context,
    "registerPropertyInspector",
    JSON.stringify({ action: `${prefix}.${suffix}`, context, payload: { settings: options.settings ?? {}, controller } }),
  );
  const messages: Array<Record<string, unknown>> = [];
  client.onPluginMessage((m) => messages.push(m as Record<string, unknown>));
  return { client, messages };
}
