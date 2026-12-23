import {
  ActionRuntime,
  ConnectionManager,
  PiBridge,
  clientIdFor,
  defaultPorts,
  launchLolka,
  realTimers,
  type Logger,
  type PiReply,
} from "@lolka-streamdeck/core";
import { MiraboxHostKey } from "./host-key";
import { MiraboxClient, parseRegistration, type HostEvent } from "./protocol";

declare const __LOLKA_RPC_PORT__: number | null;

const PLUGIN_UUID = "com.lolka.streamdock.lolkax";
const HOLD_MS = 500;

const logger: Logger = {
  debug: () => undefined,
  info: (m) => console.error(`[lolka] ${m}`),
  warn: (m, ...r) => console.error(`[lolka] ${m}`, ...r),
  error: (m, ...r) => console.error(`[lolka] ${m}`, ...r),
};

function suffixOf(action: string | undefined): string | null {
  return action?.startsWith(`${PLUGIN_UUID}.`) ? action.slice(PLUGIN_UUID.length + 1) : null;
}

async function main(): Promise<void> {
  const client = new MiraboxClient(parseRegistration(process.argv));

  const manager = new ConnectionManager({
    clientId: clientIdFor("mirabox"),
    ports: __LOLKA_RPC_PORT__ === null ? defaultPorts() : [__LOLKA_RPC_PORT__],
    log: logger,
  });
  const runtime = new ActionRuntime({
    manager,
    timers: realTimers,
    log: logger,
    holdMs: HOLD_MS,
    renderer: { explicitImages: true },
  });
  const bridge = new PiBridge(manager, { launch: () => launchLolka(), log: logger });

  const actionOf = (ev: HostEvent): { context: string; suffix: string } | null => {
    const suffix = suffixOf(ev.action);
    return ev.context && suffix ? { context: ev.context, suffix } : null;
  };
  const multi = (ev: HostEvent): boolean => ev.payload?.isInMultiAction === true;
  const desired = (ev: HostEvent): 0 | 1 | undefined => {
    const value = ev.payload?.userDesiredState;
    return value === 0 || value === 1 ? value : undefined;
  };

  client.on("willAppear", (ev) => {
    const a = actionOf(ev);
    if (!a) return;
    runtime.appear(a.context, a.suffix, new MiraboxHostKey(a.context, client), {
      controller: "key",
      settings: (ev.payload?.settings as Record<string, unknown> | undefined) ?? {},
      isInMultiAction: multi(ev),
    });
  });
  client.on("willDisappear", (ev) => ev.context && runtime.disappear(ev.context));
  client.on("didReceiveSettings", (ev) => {
    if (ev.context) runtime.settingsChanged(ev.context, (ev.payload?.settings as Record<string, unknown> | undefined) ?? {});
  });
  client.on("keyDown", (ev) => ev.context && runtime.keyDown(ev.context, { isInMultiAction: multi(ev) }));
  client.on("keyUp", (ev) => ev.context && runtime.keyUp(ev.context, { isInMultiAction: multi(ev), userDesiredState: desired(ev) }));
  client.on("dialRotate", (ev) => {
    if (ev.context) runtime.dialRotate(ev.context, { ticks: Number(ev.payload?.ticks ?? 0), pressed: ev.payload?.pressed === true });
  });
  client.on("dialDown", (ev) => ev.context && runtime.dialDown(ev.context));
  client.on("dialUp", (ev) => ev.context && runtime.dialUp(ev.context));
  client.on("touchTap", (ev) => ev.context && runtime.touchTap(ev.context, { hold: ev.payload?.hold === true }));

  const watchers = new Map<string, () => void>();
  const actions = new Map<string, string>();
  client.on("willAppear", (ev) => {
    if (ev.context && ev.action) actions.set(ev.context, ev.action);
  });
  client.on("willDisappear", (ev) => ev.context && actions.delete(ev.context));
  const reply = (ev: HostEvent) => (message: PiReply): void => {
    const action = ev.action ?? (ev.context ? actions.get(ev.context) : undefined);
    if (ev.context && action) client.sendToPropertyInspector(ev.context, action, message);
  };
  client.on("propertyInspectorDidAppear", (ev) => {
    if (!ev.context) return;
    watchers.get(ev.context)?.();
    watchers.set(ev.context, bridge.watch(reply(ev)));
  });
  client.on("propertyInspectorDidDisappear", (ev) => {
    if (!ev.context) return;
    watchers.get(ev.context)?.();
    watchers.delete(ev.context);
  });
  client.on("sendToPlugin", (ev) => void bridge.handle(ev.payload, reply(ev)));

  client.on("applicationDidLaunch", () => runtime.applicationDidLaunch());
  client.on("applicationDidTerminate", () => runtime.applicationDidTerminate());
  client.on("systemDidWakeUp", () => runtime.systemDidWakeUp());
  client.on("connectionClosed", () => {
    runtime.dispose();
    manager.stop();
    process.exit(client.opened ? 0 : 1);
  });

  manager.start();
  await client.connect();
}

main().catch((error: unknown) => {
  console.error("[lolka] плагин не запустился", error);
  process.exit(1);
});
