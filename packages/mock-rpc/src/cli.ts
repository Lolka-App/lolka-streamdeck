#!/usr/bin/env -S npx tsx
import { parseArgs } from "node:util";
import { createMockRpcServer, type ConsentMode, type MockMode } from "./server";

const USAGE = `Использование: pnpm mock [--port 6499] [--mode lolka|foreign|close-4000]
                        [--consent allow|deny|delay|remember] [--consent-delay-ms 200] [--logged-out]

Мок-сервер RPC Lolka X для разработки плагина и проверки контракта.
Режим remember ждёт ответа: напиши в терминале «allow» или «deny».`;

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "6499" },
    mode: { type: "string", default: "lolka" },
    consent: { type: "string", default: "allow" },
    "consent-delay-ms": { type: "string", default: "200" },
    "logged-out": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const modes: MockMode[] = ["lolka", "foreign", "close-4000"];
const consents: ConsentMode[] = ["allow", "deny", "delay", "remember"];
if (!modes.includes(values.mode as MockMode) || !consents.includes(values.consent as ConsentMode)) {
  console.error(USAGE);
  process.exit(2);
}

const server = await createMockRpcServer({
  port: Number(values.port),
  mode: values.mode as MockMode,
  consent: values.consent as ConsentMode,
  consentDelayMs: Number(values["consent-delay-ms"]),
  loggedOut: values["logged-out"],
});
console.log(`mock-rpc слушает ${server.url} (режим ${values.mode}, согласие ${values.consent})`);

if (values.consent === "remember") {
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    const answer = chunk.trim().toLowerCase();
    if (answer !== "allow" && answer !== "deny") return;
    for (const clientId of server.pendingConsents()) server.answerConsent(clientId, answer === "allow");
  });
}

const stop = async (): Promise<void> => {
  await server.close();
  process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
