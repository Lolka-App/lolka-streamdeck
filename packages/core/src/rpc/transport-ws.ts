import { WebSocket } from "ws";

export interface RpcSocket {
  send(text: string): void;
  close(code?: number): void;
  terminate(): void;
  ping(): void;
  onOpen(cb: () => void): void;
  onMessage(cb: (text: string) => void): void;
  onClose(cb: (code: number, reason: string) => void): void;
  onError(cb: (error: Error) => void): void;
  onPong(cb: () => void): void;
}

export type SocketFactory = (url: string) => RpcSocket;

export const createWsSocket: SocketFactory = (url) => {
  const ws = new WebSocket(url, { handshakeTimeout: 2000, perMessageDeflate: false });
  const handlers = {
    open: (): void => undefined,
    message: (_text: string): void => undefined,
    close: (_code: number, _reason: string): void => undefined,
    error: (_error: Error): void => undefined,
    pong: (): void => undefined,
  };
  ws.on("open", () => handlers.open());
  ws.on("message", (raw) => handlers.message(raw.toString()));
  ws.on("close", (code, reason) => handlers.close(code, reason.toString()));
  ws.on("error", (error) => handlers.error(error));
  ws.on("pong", () => handlers.pong());
  return {
    send: (text) => ws.send(text),
    close: (code) => {
      if (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) return;
      if (code === undefined) ws.close();
      else ws.close(code);
    },
    terminate: () => ws.terminate(),
    ping: () => {
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    },
    onOpen: (cb) => {
      handlers.open = cb;
    },
    onMessage: (cb) => {
      handlers.message = cb;
    },
    onClose: (cb) => {
      handlers.close = cb;
    },
    onError: (cb) => {
      handlers.error = cb;
    },
    onPong: (cb) => {
      handlers.pong = cb;
    },
  };
};

export function rpcUrl(port: number, clientId: string): string {
  const query = new URLSearchParams({ v: "1", client_id: clientId, encoding: "json" });
  return `ws://127.0.0.1:${port}/?${query.toString()}`;
}
