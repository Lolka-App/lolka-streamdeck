import { rpcUrl, type RpcSocket, type SocketFactory } from "./transport-ws";
import {
  RPC_PORT_FIRST,
  RPC_PORT_LAST,
  RPC_SUPPORTED_PROTOCOL,
  type ReadyData,
  type RpcDispatchFrame,
} from "./types";
import type { Logger } from "../util/logger";
import { noopLogger } from "../util/logger";

export interface DiscoveryOptions {
  clientId: string;
  createSocket: SocketFactory;
  lastGoodPort?: number | null;
  ports?: readonly number[];
  connectTimeoutMs?: number;
  firstFrameTimeoutMs?: number;
  log?: Logger;
}

export interface Discovered {
  port: number;
  socket: RpcSocket;
  ready: ReadyData;
}

export function defaultPorts(): number[] {
  const ports: number[] = [];
  for (let p = RPC_PORT_LAST; p >= RPC_PORT_FIRST; p--) ports.push(p);
  return ports;
}

export function parseLolkaReady(text: string): ReadyData | null {
  let frame: RpcDispatchFrame;
  try {
    frame = JSON.parse(text);
  } catch {
    return null;
  }
  if (frame?.cmd !== "DISPATCH" || frame.evt !== "READY") return null;
  const data = frame.data as Partial<ReadyData> | null;
  const lolka = data?.lolka;
  if (!lolka || !Number.isInteger(lolka.protocol) || lolka.protocol < 1) return null;
  if (lolka.protocol <= RPC_SUPPORTED_PROTOCOL && (!Array.isArray(lolka.commands) || !Array.isArray(lolka.events))) {
    return null;
  }
  return data as ReadyData;
}

function probe(
  port: number,
  options: DiscoveryOptions,
): Promise<Discovered | null> {
  const connectTimeout = options.connectTimeoutMs ?? 1000;
  const frameTimeout = options.firstFrameTimeoutMs ?? 2000;
  return new Promise((resolve) => {
    let socket: RpcSocket;
    try {
      socket = options.createSocket(rpcUrl(port, options.clientId));
    } catch {
      resolve(null);
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> = setTimeout(() => fail(), connectTimeout);
    const finish = (value: Discovered | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (value === null) socket.terminate();
      resolve(value);
    };
    const fail = (): void => finish(null);
    socket.onError(() => fail());
    socket.onClose(() => fail());
    socket.onOpen(() => {
      clearTimeout(timer);
      timer = setTimeout(() => fail(), frameTimeout);
    });
    socket.onMessage((text) => {
      const ready = parseLolkaReady(text);
      if (ready) finish({ port, socket, ready });
      else fail();
    });
  });
}

export async function discover(options: DiscoveryOptions): Promise<Discovered | null> {
  const log = options.log ?? noopLogger;
  const ports = [...(options.ports ?? defaultPorts())];
  const last = options.lastGoodPort;
  if (last != null) {
    const index = ports.indexOf(last);
    if (index > 0) ports.splice(index, 1);
    if (index !== 0) ports.unshift(last);
  }
  for (const port of ports) {
    const found = await probe(port, options);
    if (found) {
      log.debug(`Lolka X найдена на порту ${port}`);
      return found;
    }
  }
  return null;
}
