import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CONTRACT_COMMANDS, CONTRACT_EVENTS } from "../src/contract";
import { IS_REAL } from "../src/env";
import { expectSchema } from "../src/expect-schema";
import { closeAll, connect, connectAuthed, startTarget, type Target } from "../src/harness";
import { errorCode } from "../src/raw-client";

let target: Target;
beforeAll(async () => {
  target = await startTarget();
});
afterAll(async () => {
  closeAll();
  await target.stop();
});


describe("транспорт", () => {
  it("принимает подключение без заголовка Origin и сразу шлёт READY", async () => {
    const client = connect(target);
    const ready = await client.ready;
    expect(ready.v).toBe(1);
    expect(client.dispatches[0]?.evt).toBe("READY");
  });

  it("закрывает чужую версию протокола кодом 4004", async () => {
    expect(await connect(target, { version: "2" }).closed).toBe(4004);
  });

  it("закрывает чужую кодировку кодом 4005", async () => {
    expect(await connect(target, { encoding: "etf" }).closed).toBe(4005);
  });

  it("отвечает на ping кадром pong", async () => {
    const client = connect(target);
    await client.ready;
    expect(await client.ping()).toBe(true);
  });

  it("зарезервированный client_id с любым Origin закрывается кодом 4001", async () => {
    const client = connect(target, { origin: "https://evil.example" });
    expect(await client.closed).toBe(4001);
  });

  it("пустой, нечисловой и неназначенный из зарезервированного диапазона client_id закрываются кодом 4000", async () => {
    expect(await connect(target, { clientId: "" }).closed).toBe(4000);
    expect(await connect(target, { clientId: "not-a-number" }).closed).toBe(4000);
    expect(await connect(target, { clientId: "1050" }).closed).toBe(4000);
  });

  it("обычный числовой client_id без разрешённого Origin закрывается кодом 4001", async () => {
    expect(await connect(target, { clientId: "200000000001" }).closed).toBe(4001);
  });

  it("чужой заголовок Host отклоняется ответом 403 без апгрейда", async () => {
    const client = connect(target, { host: "evil.example" });
    expect(await client.closed).toBe(-1);
    expect(client.statusCode).toBe(403);
  });

  it("путь, отличный от «/», отвечает 404 без апгрейда", async () => {
    const client = connect(target, { path: "/other" });
    expect(await client.closed).toBe(-1);
    expect(client.statusCode).toBe(404);
  });

  it("битый JSON закрывает соединение кодом 1003", async () => {
    const client = await connectAuthed(target);
    client.ws.send("{not json");
    expect(await client.closed).toBe(1003);
  });

  it("бинарный кадр закрывает соединение кодом 1003", async () => {
    const client = await connectAuthed(target);
    client.ws.send(Buffer.from([1, 2, 3]));
    expect(await client.closed).toBe(1003);
  });

  it("сообщение больше 3 МиБ закрывает соединение кодом 1009", async () => {
    const client = await connectAuthed(target);
    client.ws.send(JSON.stringify({ cmd: "GET_GUILDS", nonce: "big", args: { pad: "x".repeat(3_300_000) } }));
    expect(await client.closed).toBe(1009);
  });

  it("запрос без nonce отвечает 4000 с nonce null", async () => {
    const client = await connectAuthed(target);
    const frame = await new Promise<{ data: { code: number }; nonce: unknown; evt: string }>((resolve) => {
      client.ws.once("message", (raw) => resolve(JSON.parse(raw.toString())));
      client.ws.send(JSON.stringify({ cmd: "GET_GUILDS", args: {} }));
    });
    expect(frame.evt).toBe("ERROR");
    expect(frame.data.code).toBe(4000);
    expect(frame.nonce).toBeNull();
  });

  it("на неизвестную команду отвечает 4002 с тем же nonce", async () => {
    const client = await connectAuthed(target);
    const reply = await client.request("NO_SUCH_COMMAND", {});
    expect(errorCode(reply)).toBe(4002);
    expect(reply.nonce).toMatch(/^n\d+$/);
  });

  it("команда игр, которую Lolka X не отдаёт плагину, отвечает 4006", async () => {
    const client = await connectAuthed(target);
    expect(errorCode(await client.request("SET_ACTIVITY", { pid: 1, activity: null }))).toBe(4006);
  });
});

describe("READY", () => {
  it("содержит блок lolka и проходит схему; пользователя в READY по WebSocket нет", async () => {
    const client = connect(target);
    const ready = await client.ready;
    expectSchema("ready", ready);
    expect("user" in ready).toBe(false);
  });

  it("объявляет все команды и события контракта", async () => {
    const ready = await connect(target).ready;
    const missingCommands = CONTRACT_COMMANDS.filter((c) => !ready.lolka.commands.includes(c));
    const missingEvents = CONTRACT_EVENTS.filter((e) => !ready.lolka.events.includes(e));
    expect(missingCommands).toEqual([]);
    expect(missingEvents).toEqual([]);
  });

  it("не объявляет лишнего: всё, чего нет в списках контракта", async () => {
    const ready = await connect(target).ready;
    const knownCommands: readonly string[] = CONTRACT_COMMANDS;
    const knownEvents: readonly string[] = CONTRACT_EVENTS;
    expect(ready.lolka.commands.filter((c) => !knownCommands.includes(c))).toEqual([]);
    expect(ready.lolka.events.filter((e) => !knownEvents.includes(e))).toEqual([]);
  });

  it.skipIf(IS_REAL)(
    "при выходе из аккаунта закрывает соединения кодом 1000 «User logged out» и перестаёт слушать порт",
    async () => {
      const mock = target.mock;
      if (!mock) throw new Error("нужен мок");
      const before = await connectAuthed(target);
      mock.setLoggedOut(true);
      expect(await before.closed).toBe(1000);
      const refused = connect(target);
      expect(await refused.closed).toBeLessThan(0);
      mock.setLoggedOut(false);
      expect((await connect(target).ready).v).toBe(1);
    },
  );
});
