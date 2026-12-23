import { expect } from "vitest";
import { violations } from "./schemas";

export function expectSchema(name: string, data: unknown): void {
  expect(violations(name, data), `${name}: ${JSON.stringify(data)}`).toEqual([]);
}
