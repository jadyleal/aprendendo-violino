import { expect, test } from "vitest";
import { midi, nomeAltura } from "./alturas";
import amostras from "./amostras/leituras-reais.json";
import { digitar } from "./digitacao";
import { criarExecucao } from "./execucao";
import { importar } from "./importar";
import { criarEscala } from "./teoria";
import type { Conteudo, Modo } from "./tipos";
import { opcoesDeTom, sugerirTonalidade, transpor } from "./transposicao";

const notas = (c: Conteudo) => c.compassos.flatMap((m) => m.eventos.flatMap((e) => (e.altura ? [e.altura] : [])));
const nomes = (c: Conteudo) => notas(c).map(nomeAltura);
const real = (nome: keyof typeof amostras) =>
  importar([{ nome, foto: true, leituras: amostras[nome].leituras }], nome).conteudo;
const TODAS = Array.from({ length: 15 }, (_, k) => k - 7);

test("de Dó para Ré, com a grafia certa", () => {
  const r = transpor(criarEscala(0, "maior"), 2);
  expect(nomes(r).slice(0, 8)).toEqual(["Ré4", "Mi4", "Fá♯4", "Sol4", "Lá4", "Si4", "Dó♯5", "Ré5"]);
  expect(r.compassos[0]!.quintas).toBe(2);
});

test.each((["maior", "menor"] as Modo[]).flatMap((m) => TODAS.map((q) => [m, q] as const)))(
  "escala %s de %i quintas vai a todos os tons sem mudar a melodia", (modo, origem) => {
    const c = criarEscala(origem, modo);
    const antes = notas(c).map(midi);
    for (const { quintas, fora } of opcoesDeTom(c)) {
      const r = transpor(c, quintas);
      const depois = notas(r).map(midi);
      const salto = depois[0]! - antes[0]!;
      expect(depois).toEqual(antes.map((m) => m + salto));
      // Mesma grafia que a escala escrita direto naquele tom, em qualquer oitava.
      const letras = (x: Conteudo) => nomes(x).map((n) => n.replace(/\d/, ""));
      expect(letras(r)).toEqual(letras(criarEscala(quintas, modo)));
      expect(fora).toBe(0);
      expect(digitar(r.compassos).flat().every((d) => d?.digitacao)).toBe(true);
    }
  });

test("oferece onze tons além do original; o original volta idêntico", () => {
  const c = criarEscala(2, "maior");
  const copia = structuredClone(c);
  expect(opcoesDeTom(c)).toHaveLength(11);
  expect(transpor(c, null)).toBe(c);
  expect(transpor(c, 2)).toBe(c);
  transpor(c, -3);
  expect(c).toEqual(copia);
});

test("música real: ritmo e tempo iguais; acidente continua acidente", () => {
  const c = real("holy");
  const r = transpor(c, 1);
  const ritmo = (x: Conteudo) => x.compassos.map((m) => m.eventos.map((e) => [e.inicio, e.duracao, e.ligada]));
  expect(ritmo(r)).toEqual(ritmo(c));
  const tempos = (x: Conteudo) => criarExecucao(x, digitar(x.compassos)).notas.map((n) => [n.inicio, n.fim]);
  expect(tempos(r)).toEqual(tempos(c));
  // Fá♯ em Dó maior vira Dó♯ em Sol maior.
  const k = nomes(c).indexOf("Fá♯4");
  expect(nomes(r)[k]).toMatch(/^Dó♯/);
});

test("escolhe a oitava com menos notas fora do alcance", () => {
  const c = real("jingle");
  for (const { quintas, fora } of opcoesDeTom(c)) {
    const sons = notas(transpor(c, quintas)).map(midi);
    const contar = (d: number) => sons.filter((m) => m + d < 55 || m + d > 83).length;
    expect(contar(0)).toBe(fora);
    expect(Math.min(contar(12), contar(-12))).toBeGreaterThanOrEqual(fora);
  }
});

test("mudança de armadura no meio acompanha e a digitação manual é descartada", () => {
  const c = criarEscala(5, "maior");
  c.compassos[1]!.quintas = 6;
  c.compassos[0]!.eventos[0]!.digitacao = { corda: "sol", dedo: 2, posicao: 1, variante: "alto" };
  const r = transpor(c, 6);
  expect(r.compassos.map((m) => m.quintas)).toEqual([6, 7, 6, 6]);
  expect(transpor(c, -5).compassos[1]!.quintas).toBe(-4);
  expect(r.compassos[0]!.eventos[0]!.digitacao).toBeNull();
  const alem = criarEscala(0, "maior");
  alem.compassos[1]!.quintas = 3;
  const s = transpor(alem, 6);
  expect(s.compassos[1]!.quintas).toBe(-3);
  const salto = midi(notas(s)[0]!) - midi(notas(alem)[0]!);
  expect(notas(s).map(midi)).toEqual(notas(alem).map((a) => midi(a) + salto));
});

test("sugere a tonalidade só quando a armadura não combina com as notas", () => {
  expect(sugerirTonalidade(real("jingle"))).toEqual({ quintas: 3, modo: "maior" });
  expect(sugerirTonalidade(real("holy"))).toBeNull();
  expect(sugerirTonalidade(real("brilha"))).toBeNull();
  for (const q of TODAS) for (const m of ["maior", "menor"] as Modo[])
    expect(sugerirTonalidade(criarEscala(q, m))).toBeNull();
});
