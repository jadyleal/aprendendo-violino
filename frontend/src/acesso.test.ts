import { afterEach, expect, test, vi } from "vitest";
import { enderecoSeguro } from "./acesso";

afterEach(() => vi.unstubAllGlobals());
const ACESSO = { liberado: true, endereco_celular: null, pin: null, seguro: true };
const HTTP = { protocol: "http:", href: "http://192.168.0.10:8000/#/partitura/3/treinar" };

test("oferece o https só quando ele faz falta e existe", () => {
  vi.stubGlobal("isSecureContext", false);
  expect(enderecoSeguro(ACESSO, HTTP)).toBe("https://192.168.0.10:8000/#/partitura/3/treinar");
  expect(enderecoSeguro({ ...ACESSO, seguro: false }, HTTP)).toBeNull();
  expect(enderecoSeguro(null, HTTP)).toBeNull();
  expect(enderecoSeguro(ACESSO, { protocol: "https:", href: "https://192.168.0.10:8000/" })).toBeNull();
  vi.stubGlobal("isSecureContext", true);
  expect(enderecoSeguro(ACESSO, { protocol: "http:", href: "http://localhost:8000/" })).toBeNull();
});
