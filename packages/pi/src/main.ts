import { pageFor } from "./pages";
import { PiClient } from "./pi-client";
import { renderPage } from "./render";

declare const __LOLKA_RPC_PORT__: number | null;
declare const __LOLKA_DEV__: boolean;

declare global {
  interface Window {
    connectElgatoStreamDeckSocket: (port: string, uuid: string, registerEvent: string, info: string, actionInfo: string) => void;
  }
}

window.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, _info, actionInfo) => {
  const client = new PiClient(port, uuid, registerEvent, actionInfo);
  const root = document.getElementById("root");
  if (!root) return;
  const page = pageFor(client.page as never, client.isDial, __LOLKA_DEV__ ? { port: __LOLKA_RPC_PORT__ } : null);
  renderPage(root, client, page, __LOLKA_RPC_PORT__);
};
