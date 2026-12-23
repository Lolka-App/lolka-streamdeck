import { RpcErrorCode } from "./types";

export class RpcRequestError extends Error {
  constructor(
    readonly code: number,
    readonly cmd: string,
    serverMessage: string,
  ) {
    super(`${cmd}: ${code} ${serverMessage}`);
    this.name = "RpcRequestError";
  }
}

export class RpcTimeoutError extends Error {
  constructor(readonly cmd: string) {
    super(`${cmd}: нет ответа`);
    this.name = "RpcTimeoutError";
  }
}

export class RpcClosedError extends Error {
  constructor(readonly cmd: string) {
    super(`${cmd}: соединение закрыто`);
    this.name = "RpcClosedError";
  }
}

export class RpcNotConnectedError extends Error {
  constructor(readonly cmd: string) {
    super(`${cmd}: нет соединения с Lolka X`);
    this.name = "RpcNotConnectedError";
  }
}

export function isRpcError(error: unknown, code?: number): error is RpcRequestError {
  return error instanceof RpcRequestError && (code === undefined || error.code === code);
}

export { RpcErrorCode };
