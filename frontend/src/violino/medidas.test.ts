import { expect, test } from "vitest";
import { nomeDoMidi } from "../musica/alturas";
import { CORDAS, candidatos, notaDoMolde, MOLDE } from "../musica/digitacao";
import { midi } from "../musica/alturas";
import type { Altura, Letra } from "../musica/tipos";
import {
  CORDA_MM, ESPELHO_MM, abaulado, descreverLugar, distanciaDaPestana, lugarDaNota, meiaLarguraDoEspelho, xDaCorda,
  zDaCorda, zDoEspelho,
} from "./medidas";

const nota = (letra: Letra, oitava: number, alteracao = 0): Altura => ({ letra, oitava, alteracao });

test("distâncias conhecidas: oitava no meio, quinta a um terço, quarta a um quarto", () => {
  expect(distanciaDaPestana(0)).toBe(0);
  expect(distanciaDaPestana(12)).toBeCloseTo(CORDA_MM / 2);
  expect(distanciaDaPestana(7)).toBeCloseTo(CORDA_MM / 3, 0);
  expect(distanciaDaPestana(5)).toBeCloseTo(CORDA_MM / 4, 0);
  // Um tom na afinação igual, a do aplicativo; na afinação pura seria 1/9 da corda, 0,7 mm adiante.
  expect(distanciaDaPestana(2)).toBeCloseTo(35.8, 1);
});

test("a frequência que sai do lugar marcado é a da nota escrita", () => {
  for (const [a, corda] of [[nota("F", 4, 1), 1], [nota("C", 5), 2], [nota("B", 5), 3], [nota("E", 7), 3]] as const) {
    const d = candidatos(a)[0]!;
    const l = lugarDaNota(a, d);
    expect(l.corda).toBe(corda);
    const solta = 440 * 2 ** ((midi(CORDAS[corda]!.solta) - 69) / 12);
    const som = solta * CORDA_MM / (CORDA_MM - distanciaDaPestana(l.semitons));
    expect(som).toBeCloseTo(440 * 2 ** ((midi(a) - 69) / 12), 3);
  }
});

test("todo lugar cabe no espelho, com a corda acima dele", () => {
  expect(distanciaDaPestana(24)).toBeLessThan(ESPELHO_MM);
  for (let corda = 0; corda < 4; corda++)
    for (let s = 0; s <= 24; s++) {
      const y = -distanciaDaPestana(s);
      const x = xDaCorda(corda, y);
      expect(Math.abs(x)).toBeLessThan(meiaLarguraDoEspelho(y));
      expect(zDaCorda(corda, y)).toBeGreaterThan(zDoEspelho(y) - abaulado(x));
    }
});

test("Sol à esquerda e Mi à direita, como quem toca vê", () => {
  expect(xDaCorda(0, 0)).toBeLessThan(xDaCorda(3, 0));
  expect(xDaCorda(0, -CORDA_MM)).toBeCloseTo(-16.8);
});

test("o molde da mão dá as notas conhecidas em cada corda", () => {
  const nome = (corda: number, k: number) => {
    const { altura, digitacao } = notaDoMolde(corda, MOLDE[k]!);
    expect(candidatos(altura)).toContainEqual(digitacao);
    return nomeDoMidi(midi(altura), altura.alteracao < 0 ? -1 : 1);
  };
  // Dedos 0, 1↓, 1, 2↓, 2↑, 3, 3↑, 4↓ e 4.
  expect(MOLDE.map((_, k) => nome(1, k))).toEqual(
    ["Ré4", "Mi♭4", "Mi4", "Fá4", "Fá♯4", "Sol4", "Sol♯4", "Lá♭4", "Lá4"]);
  expect(MOLDE.map((_, k) => nome(3, k))).toEqual(
    ["Mi5", "Fá5", "Fá♯5", "Sol5", "Sol♯5", "Lá5", "Lá♯5", "Si♭5", "Si5"]);
  expect(nome(0, 2)).toBe("Lá3");
  expect(nome(2, 3)).toBe("Dó5");
});

test("texto com a medida", () => {
  expect(descreverLugar("re", 4)).toBe("Cerca de 6,8 cm da pestana, em um violino inteiro (4/4).");
  expect(descreverLugar("la", 0)).toBe("Corda Lá solta: nenhum dedo.");
});
