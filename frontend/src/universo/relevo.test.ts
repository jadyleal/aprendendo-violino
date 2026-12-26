import { expect, test } from "vitest";
import { grausDoPainel } from "./relevo";

test("painel grande inclina menos, e nenhum passa do limite", () => {
  expect(grausDoPainel(200, 100)).toBe(7);
  expect(grausDoPainel(1200, 300)).toBeLessThan(1.5);
  expect(grausDoPainel(0, 0)).toBe(7);
});
