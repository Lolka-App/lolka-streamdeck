import { WebSocket } from "ws";
import type { ReadyPayload } from "./contract";

interface DispatchFrame {
  cmd: "DISPATCH";
  evt: string;
  data: unknown;
  nonce: null;
}
interface ResponseFrame<D = unknown> {
  cmd: string;
  data: D;
  evt: null;
  nonce: string;
}
interface ErrorFrame {
  cmd: string;
  evt: "ERROR";
  data: { code: number; message: string };
  nonce: string | null;
}

export type ReplyFrame = ResponseFrame | ErrorFrame;

export interface ConnectOptions {
  url: string;
  clientId: string;
  version?: string;
  encoding?: string;
  origin?: string;
  path?: string;
  host?: string;
}

interface Waiter {
  evt: string;
  predicate: (data: unknown) => boolean;
  resolve: (data: unknown) => void;
}

export class RawRpcClient {
  readonly ws: WebSocket;
  readonly dispatches: DispatchFrame[] = [];
  closeCode: number | null = null;
  closeReason = "";
  statusCode = 0;
  userId = "";
  readonly closed: Promise<number>;
  readonly ready: Promise<ReadyPayload>;
  private readonly pending = new Map<string, (frame: ReplyFrame) => void>();
  private readonly waiters: Waiter[] = [];
  private nextNonce = 1;
  private pongs = 0;

  constructor(options: ConnectOptions) {
    const query = new URLSearchParams({
      v: options.version ?? "1",
      client_id: options.clientId,
      encoding: options.encoding ?? "json",
    });
    const headers: Record<string, string> = {};
    if (options.origin) headers.Origin = options.origin;
    if (options.host) headers.Host = options.host;
    this.ws = new WebSocket(`${options.url}${options.path ?? "/"}?${query.toString()}`, { headers });
    this.closed = new Promise<number>((resolve) => {
      this.ws.on("close", (code, reason) => {
        this.closeCode = code;
        this.closeReason = reason.toString();
        resolve(code);
      });
      this.ws.on("unexpected-response", (req, res) => {
        this.statusCode = res.statusCode ?? 0;
        this.closeCode = -1;
        req.destroy();
        resolve(-1);
      });
      this.ws.on("error", () => {
        if (this.closeCode === null) resolve(-2);
      });
    });
    this.ws.on("error", () => undefined);
    this.ws.on("pong", () => {
      this.pongs += 1;
    });
    this.ready = new Promise<ReadyPayload>((resolve, reject) => {
      this.waitDispatch("READY", () => true, 5000).then((data) => resolve(data as ReadyPayload), reject);
    });
    this.ready.catch(() => undefined);
    this.ws.on("message", (raw) => this.onMessage(raw.toString()));
  }

  private onMessage(text: string): void {
    const frame = JSON.parse(text) as DispatchFrame | ReplyFrame;
    if (frame.cmd === "DISPATCH") {
      const dispatch = frame as DispatchFrame;
      this.dispatches.push(dispatch);
      for (const waiter of [...this.waiters]) {
        if (waiter.evt === dispatch.evt && waiter.predicate(dispatch.data)) {
          this.waiters.splice(this.waiters.indexOf(waiter), 1);
          waiter.resolve(dispatch.data);
        }
      }
      return;
    }
    const nonce = (frame as ReplyFrame).nonce;
    if (nonce) {
      const resolve = this.pending.get(nonce);
      if (resolve) {
        this.pending.delete(nonce);
        resolve(frame as ReplyFrame);
      }
    }
  }

  waitDispatch(evt: string, predicate: (data: unknown) => boolean = () => true, timeoutMs = 3000): Promise<unknown> {
    const early = this.dispatches.find((d) => d.evt === evt && predicate(d.data));
    if (early) return Promise.resolve(early.data);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`событие ${evt} не пришло за ${timeoutMs} мс`)), timeoutMs);
      this.waiters.push({
        evt,
        predicate,
        resolve: (data) => {
          clearTimeout(timer);
          resolve(data);
        },
      });
    });
  }

  count(evt: string): number {
    return this.dispatches.filter((d) => d.evt === evt).length;
  }

  async opened(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise<void>((resolve, reject) => {
      this.ws.once("open", () => resolve());
      this.ws.once("error", reject);
      this.ws.once("close", () => reject(new Error("соединение закрыто до открытия")));
      this.ws.once("unexpected-response", () => reject(new Error("сервер отклонил подключение")));
    });
  }

  request(cmd: string, args: unknown = {}, evt?: string, timeoutMs = 5000): Promise<ReplyFrame> {
    const nonce = `n${this.nextNonce++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new Error(`нет ответа на ${cmd} за ${timeoutMs} мс`));
      }, timeoutMs);
      this.pending.set(nonce, (frame) => {
        clearTimeout(timer);
        resolve(frame);
      });
      this.ws.send(JSON.stringify({ cmd, args, ...(evt ? { evt } : {}), nonce }));
    });
  }

  async call<T = unknown>(cmd: string, args: unknown = {}, evt?: string): Promise<T> {
    const reply = await this.request(cmd, args, evt);
    if (reply.evt === "ERROR") {
      throw new Error(`${cmd}: ошибка ${(reply as ErrorFrame).data.code} ${(reply as ErrorFrame).data.message}`);
    }
    return (reply as ResponseFrame<T>).data;
  }

  async ping(timeoutMs = 2000): Promise<boolean> {
    const before = this.pongs;
    this.ws.ping();
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.pongs > before) return true;
      await new Promise((r) => setTimeout(r, 10));
    }
    return false;
  }

  close(): void {
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) this.ws.close();
  }
}

export function errorCode(frame: ReplyFrame): number | null {
  return frame.evt === "ERROR" ? (frame as ErrorFrame).data.code : null;
}
