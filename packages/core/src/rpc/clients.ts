export const CLIENT_ID_STREAMDECK = "1001";
export const CLIENT_ID_STREAMDOCK = "1002";

export type HostFlavour = "elgato" | "mirabox";

export function clientIdFor(flavour: HostFlavour): string {
  return flavour === "elgato" ? CLIENT_ID_STREAMDECK : CLIENT_ID_STREAMDOCK;
}
