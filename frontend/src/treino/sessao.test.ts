import { expect, test } from "vitest";
import type { Sessao } from "../api";
import { duracaoTreino, resumir } from "./historico";
import { Cronometro } from "./sessao";

test("conta só o tempo tocando", () => {
  const c = new Cronometro();
  c.marcar(1000, true);
  c.marcar(16000, true);
  c.marcar(20000, false);
  c.marcar(90000, true);
  c.marcar(91000, false);
  expect(c.total).toBe(20000);
});

test("ao fechar a página, conta o que correu desde a última marcação", () => {
  const c = new Cronometro();
  c.atualizar(500);
  c.marcar(1000, true);
  c.atualizar(8000);
  expect(c.total).toBe(7000);
  c.marcar(9000, false);
  c.atualizar(50000);
  expect(c.total).toBe(8000);
});

test("no passo a passo, uma espera longa conta só até o limite", () => {
  const c = new Cronometro();
  c.passo(0);
  c.passo(3000);
  c.passo(603000);
  expect(c.total).toBe(18000);
});

test("depois de meia hora parado começa outro treino", () => {
  const c = new Cronometro();
  expect(c.expirou(1e9)).toBe(false);
  c.marcar(0, true);
  expect(c.expirou(1e9)).toBe(false);
  c.marcar(1000, false);
  expect(c.expirou(60000)).toBe(false);
  expect(c.expirou(31 * 60000 + 1000)).toBe(true);
});

test("duração legível", () => {
  expect([5, 60, 750, 3600, 5400].map(duracaoTreino)).toEqual(["5 s", "1 min", "13 min", "1 h", "1 h 30 min"]);
});

test("resume a semana no fuso do aparelho", () => {
  const sessao = (ano: number, mes: number, dia: number, hora: number, segundos: number): Sessao => ({
    id: `${dia}${hora}`, partitura: 1, titulo: "x", inicio: new Date(ano, mes - 1, dia, hora).toISOString(),
    segundos, velocidade: 100, modo: "continuo", trecho: null,
  });
  const r = resumir([
    sessao(2026, 12, 21, 23, 60), sessao(2026, 12, 21, 0, 30), sessao(2026, 12, 15, 12, 100),
    sessao(2026, 12, 14, 12, 999),
  ], new Date(2026, 11, 21, 23, 30));
  expect(r.dias).toHaveLength(7);
  expect(r.dias.at(-1)).toMatchObject({ nome: "Hoje", segundos: 90 });
  expect(r.dias[0]!.segundos).toBe(100);
  expect(r).toMatchObject({ semana: 190, diasAtivos: 2 });
  expect(r.porDia.map((d) => d.sessoes.length)).toEqual([2, 1, 1]);
});
