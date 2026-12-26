import { expect, test } from "vitest";
import { MIDI_MAX, MIDI_MIN, midi, nomeAltura } from "./alturas";
import { digitar } from "./digitacao";
import { type TipoExercicio, criarQuestao } from "./exercicios";
import {
  criarEscala, emPulsos, explicar, explicarArmadura, explicarFormula, lugarNaPauta, pulsosDoCompasso,
} from "./teoria";
import type { Letra, Modo } from "./tipos";

const nota = (letra: Letra, oitava: number, alteracao = 0) => ({ letra, oitava, alteracao });
const TODAS = Array.from({ length: 15 }, (_, k) => k - 7)
  .flatMap((q) => (["maior", "menor"] as Modo[]).map((m) => [q, m] as const));

test("lugar das notas na pauta", () => {
  expect(lugarNaPauta(nota("E", 4))).toBe("na 1ª linha");
  expect(lugarNaPauta(nota("F", 5))).toBe("na 5ª linha");
  expect(lugarNaPauta(nota("C", 5))).toBe("no 3º espaço");
  expect(lugarNaPauta(nota("D", 4))).toBe("logo abaixo da pauta");
  expect(lugarNaPauta(nota("C", 4))).toBe("na 1ª linha suplementar abaixo da pauta");
  expect(lugarNaPauta(nota("G", 3))).toBe("logo abaixo da 2ª linha suplementar");
  expect(lugarNaPauta(nota("B", 5))).toBe("logo acima da 1ª linha suplementar");
});

test("duração em pulsos", () => {
  expect(emPulsos(10080, 10080)).toBe("1 pulso");
  expect(emPulsos(40320, 10080)).toBe("4 pulsos");
  expect(emPulsos(15120, 10080)).toBe("1 1/2 pulso");
  expect(emPulsos(3360, 10080)).toBe("1/3 de pulso");
  expect(emPulsos(10080, 15120)).toBe("2/3 de pulso");
});

test("compassos simples e compostos", () => {
  expect(pulsosDoCompasso(4, 4)).toBe("4 pulsos de semínima");
  expect(pulsosDoCompasso(6, 8)).toBe("2 pulsos de semínima pontuada");
  expect(pulsosDoCompasso(3, 8)).toBe("3 pulsos de colcheia");
  expect(explicarFormula(12, 8)).toContain("composto");
  expect(explicarFormula(3, 4)).toContain("simples");
});

test("armadura na ordem certa e com concordância", () => {
  expect(explicarArmadura(2, "maior")).toContain("Fá e Dó são sustenidos");
  expect(explicarArmadura(1, "menor")).toMatch(/^Fá é sustenido .*Mi menor/);
  expect(explicarArmadura(-3, "maior")).toMatch(/^Si, Mi e Lá são bemóis .*Mi♭ maior/);
  expect(explicarArmadura(-1, "maior")).toContain("Si é bemol");
  expect(explicarArmadura(0, "menor")).toContain("Lá menor");
});

test.each(TODAS)("escala %i %s: intervalos, extensão e digitação corretos", (quintas, modo) => {
  const { titulo, compassos } = criarEscala(quintas, modo);
  const alturas = compassos.flatMap((c) => c.eventos.map((e) => e.altura!));
  const sons = alturas.map(midi);
  expect(sons).toHaveLength(15);
  const passos = sons.slice(1, 8).map((m, k) => m - sons[k]!);
  expect(passos).toEqual(modo === "maior" ? [2, 2, 1, 2, 2, 2, 1] : [2, 1, 2, 2, 1, 2, 2]);
  expect([...sons].reverse()).toEqual(sons);
  expect(Math.min(...sons)).toBeGreaterThanOrEqual(MIDI_MIN);
  expect(Math.max(...sons)).toBeLessThanOrEqual(MIDI_MAX);
  expect(digitar(compassos).flat().every((d) => d?.digitacao)).toBe(true);
  expect(titulo).toContain(nomeAltura(alturas[0]!).replace(/\d/, ""));
  for (const c of compassos)
    expect(c.eventos.reduce((s, e) => s + e.duracao, 0)).toBe(c.duracao);
});

test("explica a nota dentro da música", () => {
  const c = criarEscala(2, "maior");
  const [nota1, ritmo, compasso, armadura] = explicar(c, 0, 0);
  expect(nota1!.texto).toContain("1º grau da escala de Ré maior");
  expect(ritmo!.texto).toBe("Esta semínima dura 1 pulso.");
  expect(compasso!.titulo).toBe("Compasso 4/4");
  expect(armadura!.texto).toContain("Ré maior");
  expect(explicar(c, 1, 0)[0]!.texto).toContain("5º grau");
  c.compassos[0]!.eventos[0]!.altura = nota("F", 4);
  expect(explicar(c, 0, 0)[0]!.texto).toContain("não faz parte");
});

test.each(["leitura", "digitacao", "ritmo", "compasso", "armadura", "escala"] as TipoExercicio[])(
  "exercício %s: sempre há uma só resposta certa", (tipo) => {
    const certas = new Set<string>();
    let anterior = null;
    for (let k = 0; k < 400; k++) {
      const q = criarQuestao(tipo, anterior);
      expect(q.explicacao).not.toBe(anterior?.explicacao);
      expect(new Set(q.opcoes).size).toBe(q.opcoes.length);
      expect(q.opcoes.length).toBeGreaterThanOrEqual(4);
      expect(q.explicacao).toContain(q.opcoes[q.certa]!);
      certas.add(q.opcoes[q.certa]!);
      anterior = q;
    }
    expect(certas.size).toBeGreaterThanOrEqual(6);
  });

test("exercício de escala: a explicação lista as sete notas, e a certa é uma delas", () => {
  for (let k = 0; k < 400; k++) {
    const q = criarQuestao("escala");
    const [, notas, certa] = /: (.*)\. A \dª é (.*)\.$/.exec(q.explicacao)!;
    expect(notas!.split(/, | e /)).toHaveLength(7);
    expect(notas!.split(/, | e /)).toContain(certa);
    expect(q.opcoes[q.certa]).toBe(certa);
  }
});

test("a outra digitação possível nunca aparece como errada", () => {
  for (let k = 0; k < 400; k++) {
    const q = criarQuestao("digitacao");
    const outra = /Também dá com (.*)\.$/.exec(q.explicacao)?.[1];
    if (outra) expect(q.opcoes).not.toContain(outra);
  }
});
