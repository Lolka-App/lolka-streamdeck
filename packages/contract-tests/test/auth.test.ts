import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createMockRpcServer } from "@lolka-streamdeck/mock-rpc";
import { CLIENT_ID, IS_REAL } from "../src/env";
import { expectSchema } from "../src/expect-schema";
import { closeAll, connect, connectAuthed, sleep, startTarget, type Target } from "../src/harness";
import { RawRpcClient, errorCode } from "../src/raw-client";

let target: Target;
beforeAll(async () => {
  target = await startTarget();
});
afterEach(() => {
  target.mock?.setConsentMode("allow");
  target.mock?.forgetConsent(CLIENT_ID);
  target.mock?.consentDialogs.clear();
});
afterAll(async () => {
  closeAll();
  await target.stop();
});

async function authorize(client: RawRpcClient, args: Record<string, unknown> = { client_id: CLIENT_ID }) {
  return client.request("AUTHORIZE", args, undefined, 10_000);
}

describe("локальный вход", () => {
  it("любая команда до AUTHENTICATE отвечает 4006", async () => {
    const client = connect(target);
    await client.ready;
    for (const cmd of ["GET_VOICE_SETTINGS", "GET_GUILDS", "SUBSCRIBE"]) {
      expect(errorCode(await client.request(cmd, {}, cmd === "SUBSCRIBE" ? "VOICE_SETTINGS_UPDATE" : undefined))).toBe(4006);
    }
  });

  it("AUTHORIZE возвращает код (43 символа base64url), а код годится как access_token в AUTHENTICATE", async () => {
    const client = connect(target);
    await client.ready;
    const reply = await authorize(client);
    expect(errorCode(reply)).toBeNull();
    expectSchema("code", (reply as { data: unknown }).data);
    const { code } = (reply as { data: { code: string } }).data;
    const data = await client.call("AUTHENTICATE", { access_token: code });
    expectSchema("authenticate", data);
    expect((data as { access_token: string }).access_token).toBe(code);
    expect((data as { application: { id: string } }).application.id).toBe(CLIENT_ID);
    expect(await client.call("GET_VOICE_SETTINGS")).toBeTruthy();
  });

  it("плохой токен в AUTHENTICATE отвечает 4009", async () => {
    const client = connect(target);
    await client.ready;
    expect(errorCode(await client.request("AUTHENTICATE", { access_token: "not-a-token" }))).toBe(4009);
  });

  it("код одноразовый и действует только на своём соединении", async () => {
    const a = connect(target);
    const b = connect(target);
    await Promise.all([a.ready, b.ready]);
    const { code } = (await authorize(a)).data as { code: string };
    expect(errorCode(await b.request("AUTHENTICATE", { access_token: code }))).toBe(4009);
    expect(errorCode(await a.request("AUTHENTICATE", { access_token: code }))).toBeNull();
    const c = connect(target);
    await c.ready;
    const second = (await authorize(c)).data as { code: string };
    expect(errorCode(await c.request("AUTHENTICATE", { access_token: second.code }))).toBeNull();
    expect(errorCode(await c.request("AUTHENTICATE", { access_token: second.code }))).toBe(4002);
  });

  it("предпроверки AUTHORIZE: нет client_id и чужой client_id – 4007, повторный вход – 4002", async () => {
    const client = connect(target);
    await client.ready;
    expect(errorCode(await client.request("AUTHORIZE", {}))).toBe(4007);
    expect(errorCode(await client.request("AUTHORIZE", { client_id: "1099" }))).toBe(4007);
    const { code } = (await authorize(client)).data as { code: string };
    await client.call("AUTHENTICATE", { access_token: code });
    expect(errorCode(await authorize(client))).toBe(4002);
  });

  it("лишние поля OAuth (scopes и прочее) принимаются и игнорируются", async () => {
    const client = connect(target);
    await client.ready;
    const reply = await authorize(client, { client_id: CLIENT_ID, scopes: ["rpc"], username: "x" });
    expect(errorCode(reply)).toBeNull();
  });

  it.skipIf(IS_REAL)("код живёт ограниченное время: просроченный отвечает 4009", async () => {
    const mock = await createMockRpcServer({ port: 0, codeTtlMs: 50 });
    try {
      const client = new RawRpcClient({ url: mock.url, clientId: CLIENT_ID });
      await client.ready;
      const { code } = (await authorize(client)).data as { code: string };
      await sleep(120);
      expect(errorCode(await client.request("AUTHENTICATE", { access_token: code }))).toBe(4009);
      client.close();
    } finally {
      await mock.close();
    }
  });
});

describe.skipIf(IS_REAL)("согласие (мок)", () => {
  it("отказ в окне отвечает 5000, и запомненный отказ больше не показывает окно", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    mock.setConsentMode("remember");
    const client = connect(target);
    await client.ready;
    const first = authorize(client);
    await sleep(50);
    mock.answerConsent(CLIENT_ID, false);
    expect(errorCode(await first)).toBe(5000);
    const t0 = Date.now();
    expect(errorCode(await authorize(client))).toBe(5000);
    expect(Date.now() - t0).toBeLessThan(300);
    expect(mock.consentDialogs.get(CLIENT_ID)).toBe(1);
  });

  it("`prompt: \"consent\"` показывает окно снова даже после запомненного отказа", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    mock.setConsentMode("remember");
    mock.answerConsent(CLIENT_ID, false);
    const client = connect(target);
    await client.ready;
    expect(errorCode(await authorize(client))).toBe(5000);
    const retry = authorize(client, { client_id: CLIENT_ID, prompt: "consent" });
    await sleep(50);
    expect(mock.pendingConsents()).toEqual([CLIENT_ID]);
    mock.answerConsent(CLIENT_ID, true);
    expect(errorCode(await retry)).toBeNull();
  });

  it("пока окно открыто, AUTHORIZE ждёт ответа; на один client_id одно окно; запомненное согласие проходит без окна", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    mock.setConsentMode("remember");
    const a = connect(target);
    const b = connect(target);
    await Promise.all([a.ready, b.ready]);
    const first = authorize(a);
    const second = authorize(b);
    await sleep(100);
    expect(mock.pendingConsents()).toEqual([CLIENT_ID]);
    mock.answerConsent(CLIENT_ID, true);
    expect(errorCode(await first)).toBeNull();
    expect(errorCode(await second)).toBeNull();
    expect(mock.consentDialogs.get(CLIENT_ID)).toBe(1);
    const third = connect(target);
    await third.ready;
    const t0 = Date.now();
    expect(errorCode(await authorize(third))).toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
    expect(mock.consentDialogs.get(CLIENT_ID)).toBe(1);
  });

  it("закрытие окна крестиком отвечает 5000 и ничего не запоминает", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    mock.setConsentMode("remember");
    const client = connect(target);
    await client.ready;
    const pending = authorize(client);
    await sleep(50);
    mock.closeConsentWindow(CLIENT_ID);
    expect(errorCode(await pending)).toBe(5000);
    expect(mock.rememberedConsent(CLIENT_ID)).toBeUndefined();
  });

  it("отзыв согласия закрывает соединение кодом 4003, следующий AUTHORIZE отвечает 5000 без окна", async () => {
    const mock = target.mock;
    if (!mock) throw new Error("нужен мок");
    const client = await connectAuthed(target);
    mock.revokeConsent(CLIENT_ID);
    expect(await client.closed).toBe(4003);
    expect(client.closeReason).toBe("Token revoked");
    const again = connect(target);
    await again.ready;
    expect(errorCode(await authorize(again))).toBe(5000);
  });
});
