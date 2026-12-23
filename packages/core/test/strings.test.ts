import { describe, expect, it } from "vitest";
import * as core from "../src/index";
import { ACTIONS } from "../src/actions-table";
import { buttonTexts, connectionTexts, errorText, pluginTexts, piTexts, viewTexts } from "../src/strings.ru";
import { RpcErrorCode } from "../src/rpc/types";
import { textViolations } from "../src/text-rules";

function flattenStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (value && typeof value === "object") for (const v of Object.values(value)) flattenStrings(v, out);
  return out;
}

function visibleStrings(): string[] {
  return [
    ...Object.values(connectionTexts),
    ...Object.values(buttonTexts),
    ...Object.values(viewTexts),
    ...Object.values(pluginTexts),
    ...flattenStrings(piTexts),
    ...ACTIONS.flatMap((a) => [a.name, a.tooltip, ...Object.values(a.dial ?? {})]),
    ...Object.values(RpcErrorCode).map((code) => errorText(code)),
    errorText(999_999),
  ];
}

describe("видимые строки", () => {
  it("их достаточно, чтобы проверка что-то значила", () => {
    expect(visibleStrings().length).toBeGreaterThan(15);
    expect(core.connectionTexts).toBe(connectionTexts);
  });

  it.each(visibleStrings())("«%s» без запрещённых знаков", (text) => {
    expect(textViolations(text)).toEqual([]);
  });

  it("проверка действительно ловит нарушения", () => {
    expect(textViolations("а — б")).toHaveLength(1);
    expect(textViolations("а - б")).toHaveLength(1);
    expect(textViolations("круто 🎉")).toHaveLength(1);
    expect(textViolations("Открой Lolka X – всё готово")).toEqual([]);
  });

  it("у каждого кода ошибки есть свой текст", () => {
    for (const code of Object.values(RpcErrorCode)) expect(errorText(code).length).toBeGreaterThan(5);
  });
});
