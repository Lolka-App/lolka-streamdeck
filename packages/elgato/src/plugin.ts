import streamDeck from "@elgato/streamdeck";
import {
  ACTIONS,
  ActionRuntime,
  ConnectionManager,
  PiBridge,
  clientIdFor,
  defaultPorts,
  launchLolka,
  realTimers,
  type Logger,
} from "@lolka-streamdeck/core";
import { LolkaAction } from "./lolka-action";

declare const __LOLKA_RPC_PORT__: number | null;

const PLUGIN_UUID = "app.lolka.streamdeck";
const HOLD_MS = 500;

function sdkLogger(): Logger {
  const log = streamDeck.logger;
  return {
    debug: (m, ...r) => log.debug(m, ...r),
    info: (m, ...r) => log.info(m, ...r),
    warn: (m, ...r) => log.warn(m, ...r),
    error: (m, ...r) => log.error(m, ...r),
  };
}

const manager = new ConnectionManager({
  clientId: clientIdFor("elgato"),
  ports: __LOLKA_RPC_PORT__ === null ? defaultPorts() : [__LOLKA_RPC_PORT__],
  log: sdkLogger(),
});

const runtime = new ActionRuntime({
  manager,
  timers: realTimers,
  log: sdkLogger(),
  holdMs: HOLD_MS,
  renderer: { explicitImages: false },
});

const bridge = new PiBridge(manager, { launch: () => launchLolka(), log: sdkLogger() });

for (const spec of ACTIONS) {
  streamDeck.actions.registerAction(new LolkaAction(`${PLUGIN_UUID}.${spec.suffix}`, spec.suffix, runtime, bridge));
}

streamDeck.system.onApplicationDidLaunch(() => runtime.applicationDidLaunch());
streamDeck.system.onApplicationDidTerminate(() => runtime.applicationDidTerminate());
streamDeck.system.onSystemDidWakeUp(() => runtime.systemDidWakeUp());

manager.start();
await streamDeck.connect();
