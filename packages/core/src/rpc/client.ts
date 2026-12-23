import { RpcClosedError, RpcRequestError, RpcTimeoutError } from "./errors";
import type { RpcSocket } from "./transport-ws";
import type {
  RpcCommandMap,
  RpcCommandName,
  RpcDispatchFrame,
  RpcErrorFrame,
  RpcResponseFrame,
} from "./types";
import type { Logger } from "../util/logger";
import { noopLogger } from "../util/logger";

export const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
export const SELECT_VOICE_TIMEOUT_MS = 15_000;
export interface RequestOptions {
  timeoutMs?: number;
}

type Pending = {
  cmd: string;
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
};

function defaultTimeout(cmd: string): number {
  if (cmd === "SELECT_VOICE_CHANNEL") return SELECT_VOICE_TIMEOUT_MS;
  if (cmd === "AUTHORIZE") return Infinity;
  return DEFAULT_REQUEST_TIMEOUT_MS;
}

export class RpcClient {
  private readonly pending = new Map<string, Pending>();
  private nextNonce = 1;
  private closed = false;
  private dispatchHandler: (frame: RpcDispatchFrame) => void = () => undefined;
  private closeHandler: (code: number, reason: string) => void = () => undefined;

  constructor(
    private readonly socket: RpcSocket,
    private readonly log: Logger = noopLogger,
  ) {
    socket.onMessage((text) => this.onMessage(text));
    socket.onClose((code, reason) => this.onClose(code, reason));
    socket.onError((error) => this.log.debug("ошибка сокета", error.message));
  }

  onDispatch(handler: (frame: RpcDispatchFrame) => void): void {
    this.dispatchHandler = handler;
  }

  onClosed(handler: (code: number, reason: string) => void): void {
    this.closeHandler = handler;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  ping(): void {
    this.socket.ping();
  }

  onPong(handler: () => void): void {
    this.socket.onPong(handler);
  }

  close(code?: number): void {
    this.socket.close(code);
  }

  terminate(): void {
    this.socket.terminate();
    this.onClose(1006, "");
  }

  request<C extends RpcCommandName>(
    cmd: C,
    args: RpcCommandMap[C]["args"],
    options: RequestOptions = {},
  ): Promise<RpcCommandMap[C]["data"]> {
    return this.send(cmd, args, undefined, options) as Promise<RpcCommandMap[C]["data"]>;
  }

  subscribe(evt: string, args: Record<string, unknown> = {}): Promise<unknown> {
    return this.send("SUBSCRIBE", args, evt, {});
  }

  unsubscribe(evt: string, args: Record<string, unknown> = {}): Promise<unknown> {
    return this.send("UNSUBSCRIBE", args, evt, {});
  }

  private send(cmd: string, args: unknown, evt: string | undefined, options: RequestOptions): Promise<unknown> {
    if (this.closed) return Promise.reject(new RpcClosedError(cmd));
    const nonce = `n${this.nextNonce++}`;
    return new Promise((resolve, reject) => {
      const timeoutMs = options.timeoutMs ?? defaultTimeout(cmd);
      const timer = Number.isFinite(timeoutMs)
        ? setTimeout(() => {
            this.pending.delete(nonce);
            reject(new RpcTimeoutError(cmd));
          }, timeoutMs)
        : null;
      this.pending.set(nonce, { cmd, resolve, reject, timer });
      try {
        this.socket.send(JSON.stringify({ cmd, args, ...(evt ? { evt } : {}), nonce }));
      } catch (error) {
        if (timer) clearTimeout(timer);
        this.pending.delete(nonce);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private onMessage(text: string): void {
    let frame: RpcDispatchFrame | RpcResponseFrame | RpcErrorFrame;
    try {
      frame = JSON.parse(text);
    } catch {
      this.log.warn("не разобрали кадр от Lolka X");
      return;
    }
    if (frame.cmd === "DISPATCH") {
      this.dispatchHandler(frame as RpcDispatchFrame);
      return;
    }
    const nonce = (frame as RpcResponseFrame).nonce;
    const pending = nonce ? this.pending.get(nonce) : undefined;
    if (!pending || !nonce) return;
    this.pending.delete(nonce);
    if (pending.timer) clearTimeout(pending.timer);
    if (frame.evt === "ERROR") {
      const data = (frame as RpcErrorFrame).data;
      this.log.debug(`ошибка ${data.code} на ${pending.cmd}: ${data.message}`);
      pending.reject(new RpcRequestError(data.code, pending.cmd, data.message));
    } else {
      pending.resolve((frame as RpcResponseFrame).data ?? null);
    }
  }

  private onClose(code: number, reason: string): void {
    if (this.closed) return;
    this.closed = true;
    for (const [nonce, pending] of this.pending) {
      if (pending.timer) clearTimeout(pending.timer);
      pending.reject(new RpcClosedError(pending.cmd));
      this.pending.delete(nonce);
    }
    this.closeHandler(code, reason);
  }
}
