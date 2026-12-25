import { expect, test } from "vitest";
import { criarConteudo, inserirCompasso, removerCompasso } from "./edicao";
import type { Lugar } from "./importar";
import { compassosPorSetor, dividirEmSetores } from "./setores";

const conteudo = (quantidade: number) => criarConteudo({
  titulo: "T", compositor: null, tempos: 4, unidade: 4, quintas: 0, modo: "maior", bpm: 60, quantidade,
});
const linha = (n: number, quantos: number): Lugar[] => Array.from({ length: quantos }, (_, k) => (
  { pagina: 0, linha: n, inicio: k / quantos, fim: (k + 1) / quantos }));

test("setores de até quatro compassos, sem passar de uma linha para outra", () => {
  const { setores, compassos } = dividirEmSetores(
    conteudo(16).compassos, [...linha(0, 10), ...linha(1, 5), ...linha(2, 1)]);
  expect([...compassosPorSetor(compassos).values()].map((x) => x.length)).toEqual([3, 4, 3, 3, 2, 1]);
  expect(setores.map((s) => s.lugar!.linha)).toEqual([0, 0, 0, 1, 1, 2]);
  expect([setores[1]!.lugar!.inicio, setores[1]!.lugar!.fim]).toEqual([0.3, 0.7]);
});

test("sem lugar na foto, ainda divide a música", () => {
  const { setores, compassos } = dividirEmSetores(conteudo(9).compassos, []);
  expect([...compassosPorSetor(compassos).values()].map((x) => x.length)).toEqual([3, 3, 3]);
  expect(setores.every((s) => s.lugar === null)).toBe(true);
});

test("inserir e remover compassos não desloca os outros setores", () => {
  const c = conteudo(8);
  c.compassos = dividirEmSetores(c.compassos, []).compassos;
  const setores = (x: typeof c) => x.compassos.map((k) => k.setor);
  expect(setores(inserirCompasso(c, 1))).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1]);
  expect(setores(removerCompasso(c, 0))).toEqual([0, 0, 0, 1, 1, 1, 1]);
});
