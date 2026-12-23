import type {
  RpcChannel,
  UserStatus,
  VoiceConnectionStatusData,
  VoiceSettings,
  VoiceStateEntry,
} from "../rpc/types";
import { Emitter } from "../util/emitter";

export type ConnectionKind =
  | "disconnected"
  | "connecting"
  | "awaiting-consent"
  | "denied"
  | "outdated"
  | "plugin-outdated"
  | "logged-out"
  | "connected";

export interface RpcState {
  connection: ConnectionKind;
  port: number | null;
  version: string | null;
  commands: ReadonlySet<string>;
  events: ReadonlySet<string>;
  selfUserId: string | null;
  voiceSettings: VoiceSettings | null;
  channel: RpcChannel | null;
  voiceStates: ReadonlyMap<string, VoiceStateEntry>;
  speaking: ReadonlySet<string>;
  voiceConnection: VoiceConnectionStatusData | null;
  video: boolean | null;
  screenshare: boolean | null;
  status: UserStatus | null;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

export function initialState(): RpcState {
  return {
    connection: "disconnected",
    port: null,
    version: null,
    commands: EMPTY_SET,
    events: EMPTY_SET,
    selfUserId: null,
    voiceSettings: null,
    channel: null,
    voiceStates: new Map(),
    speaking: EMPTY_SET,
    voiceConnection: null,
    video: null,
    screenshare: null,
    status: null,
  };
}

export class RpcStore {
  private current: RpcState = initialState();
  private readonly changes = new Emitter<RpcState>();

  get state(): RpcState {
    return this.current;
  }

  subscribe(listener: (state: RpcState) => void): () => void {
    return this.changes.on(listener);
  }

  set(patch: Partial<RpcState>): void {
    this.current = { ...this.current, ...patch };
    this.changes.emit(this.current);
  }

  resetData(connection: ConnectionKind): void {
    this.current = { ...initialState(), connection };
    this.changes.emit(this.current);
  }

  supports(command: string): boolean {
    return this.current.commands.has(command);
  }

  supportsAll(commands: readonly string[]): boolean {
    return commands.every((c) => this.current.commands.has(c));
  }
}
