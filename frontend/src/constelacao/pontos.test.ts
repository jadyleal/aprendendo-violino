import { expect, test } from "vitest";
import type { Topico } from "../musica/teoria";
import { criarEstrelas, orientar, proximaApagada } from "./pontos";

const T: Topico[] = ["pauta", "violino", "ritmo"];

test("brilho segue os acertos seguidos e a acesa fica cheia", () => {
  const e = criarEstrelas(T, [
    { topico: "pauta", seguidas: 2, acesa: false }, { topico: "ritmo", seguidas: 5, acesa: true },
  ]);
  expect(e.map((x) => [x.brilho, x.acesa])).toEqual([[0.4, false], [0, false], [1, true]]);
});

test("próxima apagada: depois da atual, com volta, sem repetir a atual", () => {
  const e = criarEstrelas(T, [{ topico: "violino", seguidas: 5, acesa: true }]);
  expect(proximaApagada(e)).toBe("pauta");
  expect(proximaApagada(e, "pauta")).toBe("ritmo");
  expect(proximaApagada(e, "ritmo")).toBe("pauta");
  const todas = criarEstrelas(T, T.map((topico) => ({ topico, seguidas: 5, acesa: true })));
  expect(proximaApagada(todas, "pauta")).toBeNull();
});

test("em pé, a primeira lição fica no alto", () => {
  expect(orientar([-8, 1, 2], true)).toEqual([1, 8, 2]);
  expect(orientar([-8, 1, 2], false)).toEqual([-8, 1, 2]);
});
