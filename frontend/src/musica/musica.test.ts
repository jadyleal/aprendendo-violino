import { describe, expect, test } from "vitest";
import { alteracaoDaArmadura, alturaMaisProxima, frequencia, midi, moverGrau, nomeAltura } from "./alturas";
import { candidatos, descreverDigitacao, digitar } from "./digitacao";
import {
  SILENCIO, alternarLigadura, alternarTercina, colocar, criarConteudo, definirAltura,
  definirDigitacao, inserirCompasso, removerCompasso,
} from "./edicao";
import { gerarMusicXml } from "./musicxml";
import { FIGURAS, duracaoDoCompasso, preencherComPausas, pulsoDoCompasso, ticksDaFigura } from "./tempo";
import type { Altura, Conteudo, Figura, Letra } from "./tipos";

/** "F#4" → altura */
function nota(texto: string): Altura {
  return {
    letra: texto[0] as Letra,
    alteracao: (texto.match(/#/g)?.length ?? 0) - (texto.match(/b/g)?.length ?? 0),
    oitava: Number(texto.at(-1)),
  };
}
const som = (t: string) => ({ ...SILENCIO, altura: nota(t) });
const vazia = (tempos = 4, unidade = 4, quantidade = 2) => criarConteudo({
  titulo: "T", compositor: null, tempos, unidade, quintas: 0, modo: "maior", bpm: 60, quantidade,
});
/** Coloca as notas em sequência no primeiro compasso. */
function melodia(notas: string[], figura: Figura = "seminima"): Conteudo {
  return notas.reduce((c, n, i) => colocar(c, 0, i, som(n), figura, 0), vazia());
}
const dedos = (c: Conteudo) =>
  digitar(c.compassos).flat().filter((x) => x !== null)
    .map((x) => x.digitacao && `${x.digitacao.corda}${x.digitacao.dedo}`);
const compassosCompletos = (c: Conteudo) =>
  c.compassos.every((m) => {
    let t = 0;
    for (const e of m.eventos) {
      if (e.inicio !== t || e.duracao !== ticksDaFigura(e.figura, e.pontos, e.quialtera)) return false;
      t += e.duracao;
    }
    return t === m.duracao;
  });

describe("alturas", () => {
  test("afinação das cordas e frequência", () => {
    expect(["G3", "D4", "A4", "E5"].map((n) => midi(nota(n)))).toEqual([55, 62, 69, 76]);
    expect(frequencia(69)).toBe(440);
    expect(frequencia(57)).toBe(220);
    expect(frequencia(69, 442)).toBe(442);
  });
  test("armadura", () => {
    expect(alteracaoDaArmadura("F", 1)).toBe(1);
    expect(alteracaoDaArmadura("C", 1)).toBe(0);
    expect(alteracaoDaArmadura("B", -1)).toBe(-1);
    expect(alteracaoDaArmadura("E", -1)).toBe(0);
  });
  test("mover por graus cruza a oitava e segue a armadura", () => {
    expect(nomeAltura(moverGrau(nota("B4"), 1, 2))).toBe("Dó♯5");
    expect(nomeAltura(moverGrau(nota("C4"), -1, -2))).toBe("Si♭3");
  });
  test("letra digitada fica perto da nota anterior e no alcance", () => {
    expect(nomeAltura(alturaMaisProxima("D", 0, 71))).toBe("Ré5");
    expect(nomeAltura(alturaMaisProxima("F", 0, 55))).toBe("Fá4");
  });
});

describe("tempo", () => {
  test("durações com ponto e quiáltera", () => {
    expect(ticksDaFigura("seminima")).toBe(10080);
    expect(ticksDaFigura("seminima", 1)).toBe(15120);
    expect(ticksDaFigura("seminima", 2)).toBe(17640);
    expect(3 * ticksDaFigura("colcheia", 0, [3, 2])).toBe(10080);
    expect(FIGURAS.every((f) => Number.isInteger(ticksDaFigura(f, 0, [7, 4])))).toBe(true);
  });
  test("pulso em compassos simples e compostos", () => {
    expect(pulsoDoCompasso(4, 4)).toBe(10080);
    expect(pulsoDoCompasso(2, 2)).toBe(20160);
    expect(pulsoDoCompasso(6, 8)).toBe(15120);
    expect(pulsoDoCompasso(3, 8)).toBe(5040);
  });
  test.each([[2, 4], [3, 4], [4, 4], [5, 4], [2, 2], [3, 8], [6, 8], [9, 8], [12, 8]])(
    "pausas completam %i/%i a partir de qualquer colcheia", (tempos, unidade) => {
      const duracao = duracaoDoCompasso(tempos, unidade);
      for (let t = 0; t < duracao; t += 5040) {
        const soma = preencherComPausas(t, duracao, { tempos, unidade, duracao })
          .reduce((s, p) => s + p.duracao, 0);
        expect(soma).toBe(duracao - t);
      }
    });
});

describe("digitação", () => {
  test("exemplos do MUSIC_ENGINE.md na corda Ré", () => {
    const naCordaRe = (n: string) =>
      candidatos(nota(n)).filter((d) => d.corda === "re").map(descreverDigitacao);
    expect(naCordaRe("D4")).toEqual(["corda Ré solta"]);
    expect(naCordaRe("E4")).toEqual(["corda Ré, dedo 1"]);
    expect(naCordaRe("F4")).toEqual(["corda Ré, dedo 2 baixo"]);
    expect(naCordaRe("F#4")).toEqual(["corda Ré, dedo 2 alto"]);
    expect(naCordaRe("G4")).toEqual(["corda Ré, dedo 3"]);
    expect(naCordaRe("A4")).toEqual(["corda Ré, dedo 4"]);
    expect(candidatos(nota("A4")).map(descreverDigitacao)).toContain("corda Lá solta");
  });
  test("a grafia decide entre 3 alto e 4 baixo", () => {
    expect(dedos(melodia(["Eb5"]))).toEqual(["la4"]);
    expect(dedos(melodia(["D#5"]))).toEqual(["la3"]);
  });
  test("toda nota entre Sol3 e Si5 tem solução; fora disso é sinalizada", () => {
    const subindo = Array.from({ length: 29 }, (_, k) => 55 + k);
    for (const m of subindo) {
      const letra = (["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][m % 12])!;
      const a = nota(`${letra}${Math.floor(m / 12) - 1}`);
      expect(midi(a)).toBe(m);
      expect(candidatos(a).length).toBeGreaterThan(0);
    }
    for (const fora of ["F#3", "F7"]) {
      const [r] = digitar(melodia([fora]).compassos)[0]!;
      expect(r).toMatchObject({ digitacao: null, problema: "Fora do alcance do violino." });
    }
  });
  test("acima do Si5 usa a corda Mi em outra posição; até o Si5, nunca", () => {
    for (let m = 55; m <= 100; m++) {
      const letra = (["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][m % 12])!;
      const opcoes = candidatos(nota(`${letra}${Math.floor(m / 12) - 1}`));
      expect(opcoes.length).toBeGreaterThan(0);
      expect(opcoes.every((d) => (m <= 83 ? d.posicao === 1 : d.posicao > 1 && d.corda === "mi"
        && d.dedo > 0 && d.posicao <= 12))).toBe(true);
    }
    const terceira = (n: string) =>
      candidatos(nota(n)).filter((d) => d.posicao === 3).map(descreverDigitacao);
    expect(terceira("C6")).toEqual(["corda Mi, dedo 3, 3ª posição"]);
    expect(terceira("C#6")).toContain("corda Mi, dedo 3 alto, 3ª posição");
    expect(terceira("D6")).toEqual(["corda Mi, dedo 4, 3ª posição"]);
  });
  const maos = (notas: string[]) => digitar(melodia(notas).compassos).flat()
    .filter((x) => x !== null).map((x) => `${x.digitacao!.posicao}/${x.digitacao!.dedo}`);
  test("nota aguda isolada vai à posição usual mais baixa e a mão volta à primeira", () => {
    expect(maos(["B5", "C6", "B5"])).toEqual(["1/4", "3/3", "1/4"]);
    expect(maos(["A5", "D6", "G5"])).toEqual(["1/3", "3/4", "1/2"]);
    expect(maos(["E6"])).toEqual(["4/4"]);
  });
  test("notas agudas seguidas ficam na mesma posição quando a mão alcança", () => {
    expect(maos(["C#6", "D#6", "E6", "D#6"])).toEqual(["4/2", "4/3", "4/4", "4/3"]);
    // Uma mudança só, em vez de passar pela terceira no caminho.
    expect(maos(["A5", "C#6", "D#6"])).toEqual(["1/3", "4/2", "4/3"]);
    expect(maos(["E6", "D#6", "C#6", "B5"])).toEqual(["4/4", "4/3", "4/2", "1/4"]);
  });
  test("prefere corda solta e respeita a escolha manual", () => {
    const c = melodia(["G4", "A4", "G4"]);
    expect(dedos(c)).toEqual(["re3", "la0", "re3"]);
    const manual = definirDigitacao(c, 0, 1, { corda: "re", dedo: 4, posicao: 1, variante: "normal" });
    expect(dedos(manual)).toEqual(["re3", "re4", "re3"]);
    expect(digitar(manual.compassos)[0]![1]!.origem).toBe("manual");
    // Mudar a altura descarta a escolha, que não serve mais.
    expect(definirAltura(manual, 0, 1, nota("B4")).compassos[0]!.eventos[1]!.digitacao).toBeNull();
  });
  test("prolongamento mantém a digitação da nota inicial", () => {
    let c = melodia(["A4", "A4"]);
    c = definirDigitacao(c, 0, 0, { corda: "re", dedo: 4, posicao: 1, variante: "normal" });
    expect(dedos(alternarLigadura(c, 0, 0))).toEqual(["re4", "re4"]);
  });
});

describe("edição", () => {
  test("nota curta em compasso vazio deixa o resto em pausas", () => {
    const c = colocar(vazia(), 0, 0, som("D4"), "colcheia", 1);
    expect(compassosCompletos(c)).toBe(true);
    expect(c.compassos[0]!.eventos[0]).toMatchObject({ tipo: "nota", duracao: 7560 });
  });
  test("aumentar a duração cobre as notas seguintes; o que não cabe é recusado", () => {
    const c = melodia(["D4", "E4", "F4", "G4"]);
    const maior = colocar(c, 0, 1, som("E4"), "seminima", 1);
    expect(compassosCompletos(maior)).toBe(true);
    expect(maior.compassos[0]!.eventos.map((e) => e.tipo)).toEqual(["nota", "nota", "pausa", "nota"]);
    expect(() => colocar(c, 0, 3, som("G4"), "minima", 0)).toThrow("não cabe");
    expect(c.compassos[0]!.eventos).toHaveLength(4);
  });
  test("tercina vai e volta, e protege as notas do meio", () => {
    const c = melodia(["D4", "E4", "F4", "G4"]);
    const t = alternarTercina(c, 0, 1);
    expect(compassosCompletos(t)).toBe(true);
    expect(t.compassos[0]!.eventos).toHaveLength(6);
    expect(alternarTercina(t, 0, 2)).toEqual(c);
    expect(() => colocar(t, 0, 2, som("A4"), "seminima", 0)).toThrow("tercina");
    // Uma nota longa que avança sobre a tercina a substitui por inteiro.
    const longa = colocar(t, 0, 0, som("D4"), "seminima", 1);
    expect(compassosCompletos(longa)).toBe(true);
    expect(longa.compassos[0]!.eventos.every((e) => e.quialtera[0] === 1)).toBe(true);
  });
  test("ligadura exige a mesma altura, inclusive entre compassos", () => {
    let c = melodia(["D4", "E4", "F4", "G4"]);
    expect(() => alternarLigadura(c, 0, 3)).toThrow("mesma altura");
    c = alternarLigadura(colocar(c, 1, 0, som("G4"), "minima", 0), 0, 3);
    expect(c.compassos[0]!.eventos[3]!.ligada).toBe(true);
    expect(definirAltura(c, 1, 0, nota("A4")).compassos[0]!.eventos[3]!.ligada).toBe(false);
    expect(inserirCompasso(c, 0).compassos[0]!.eventos[3]!.ligada).toBe(false);
  });
  test("mudanças de andamento acompanham compassos inseridos e removidos", () => {
    const c: Conteudo = {
      ...vazia(4, 4, 3),
      andamentos: [{ tick: 0, bpm: 60, pulso: 10080 }, { tick: 40320, bpm: 90, pulso: 10080 }],
    };
    expect(inserirCompasso(c, 0).andamentos.map((a) => a.tick)).toEqual([0, 80640]);
    expect(removerCompasso(c, 1).andamentos).toEqual(c.andamentos);
    expect(removerCompasso(c, 0).andamentos).toEqual([{ tick: 0, bpm: 90, pulso: 10080 }]);
    expect(() => removerCompasso(vazia(4, 4, 1), 0)).toThrow("pelo menos um");
  });
});

test("MusicXML é bem formado e descreve ligadura, tercina e digitação", () => {
  let c = melodia(["F#4", "F#4", "A4", "B4"]);
  c = { ...alternarTercina(alternarLigadura(c, 0, 0), 0, 2), titulo: 'A & "B" <C>' };
  const doc = new DOMParser().parseFromString(gerarMusicXml(c, digitar(c.compassos)), "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelector("work-title")!.textContent).toBe('A & "B" <C>');
  expect([...doc.querySelectorAll("tie")].map((t) => t.getAttribute("type"))).toEqual(["start", "stop"]);
  expect(doc.querySelectorAll("tuplet")).toHaveLength(2);
  expect([...doc.querySelectorAll("fingering")].map((f) => f.textContent)).toEqual(["2↑", "0", "0", "0", "1"]);
  expect([...doc.querySelectorAll("lyric text")].map((f) => f.textContent)).toEqual(["Ré", "Lá"]);
});

test("a partitura avisa quando a mão muda de posição e quando volta", () => {
  const c = melodia(["B5", "C6", "D6", "E5"]);
  const xml = gerarMusicXml(c, digitar(c.compassos));
  expect([...xml.matchAll(/<text>(.*?)<\/text>/g)].map((m) => m[1])).toEqual(["Mi", "3ª", "1ª"]);
});
