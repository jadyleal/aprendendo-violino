import { describe, expect, test } from "vitest";
import { digitar } from "../musica/digitacao";
import { SILENCIO, colocar, criarConteudo } from "../musica/edicao";
import { criarExecucao } from "../musica/execucao";
import { frequencia } from "../musica/alturas";
import type { Altura, Figura, Letra } from "../musica/tipos";
import { detectarHz, hzParaMidi, tamanhoDaJanela } from "./afinador";
import { type Avaliacao, type Situacao, avaliar, contar } from "./avaliacao";
import { Gravacao } from "./gravacao";
import { contarSequencia, estrelas } from "./recompensas";
import type { Passagem } from "./transporte";

const TAXA = 48000;
/** Som com harmônicos, como o de uma corda; o fundamental pode ser fraco, como em microfone de notebook. */
function corda(hz: number, segundos: number, fundamental = 1, volume = 0.1): Float32Array {
  return Float32Array.from({ length: Math.round(segundos * TAXA) }, (_, i) => {
    let s = 0;
    for (let h = 1; h <= 8 && h * hz < TAXA / 2; h++)
      s += ((h === 1 ? fundamental : 1) / h) * Math.sin((2 * Math.PI * hz * h * i) / TAXA + h);
    return s * volume;
  });
}
/** Ruído sempre igual, para o teste não variar. */
function ruido(n: number, volume: number): Float32Array {
  let x = 1;
  return Float32Array.from({ length: n }, () => {
    x = (x * 48271) % 2147483647;
    return (x / 1073741823.5 - 1) * volume;
  });
}

describe("altura do som", () => {
  test.each([1, 0.15])("de Sol3 a Mi7 erra menos de 5 centésimos (fundamental %f)", (fundamental) => {
    // Só nas graves o microfone pequeno perde o fundamental.
    for (let m = 55; m <= (fundamental < 1 ? 76 : 100); m++)
      for (const desvio of [-0.2, 0, 0.3]) {
        const x = corda(frequencia(m + desvio), 0.0427, fundamental).subarray(0, tamanhoDaJanela(TAXA));
        const hz = detectarHz(x, TAXA);
        expect(hz, `nota ${m}`).not.toBeNull();
        expect(Math.abs(hzParaMidi(hz!, 440) - m - desvio), `nota ${m}`).toBeLessThan(0.05);
      }
  });
  test("silêncio e ruído não viram nota; nota com ruído continua nota", () => {
    const n = tamanhoDaJanela(TAXA);
    expect(detectarHz(new Float32Array(n), TAXA)).toBeNull();
    expect(detectarHz(ruido(n, 0.1), TAXA)).toBeNull();
    const chiado = ruido(n, 0.02);
    const x = corda(440, 0.0427).subarray(0, n).map((v, i) => v + chiado[i]!);
    expect(hzParaMidi(detectarHz(x, TAXA)!, 440)).toBeCloseTo(69, 1);
  });
});

const T0 = 10;
function musica(notas: string[], figura: Figura = "seminima", bpm = 60) {
  const vazia = criarConteudo({
    titulo: "T", compositor: null, tempos: 4, unidade: 4, quintas: 0, modo: "maior", bpm, quantidade: 1,
  });
  const c = notas.reduce((m, n, i) => {
    const altura: Altura = { letra: n[0] as Letra, alteracao: 0, oitava: Number(n[1]) };
    return colocar(m, 0, i, { ...SILENCIO, altura }, figura, 0);
  }, vazia);
  return criarExecucao(c, digitar(c.compassos));
}
type Tocada = { midi: number; de: number; ate: number };
/** Grava um "violinista": cada som em segundos depois do primeiro pulso. */
function gravar(sons: Tocada[], fim: number, atraso = 0.08): Gravacao {
  const x = new Float32Array(Math.round((fim + 1.5) * TAXA));
  for (const s of sons)
    x.set(corda(frequencia(s.midi), s.ate - s.de), Math.round((s.de + atraso + 1) * TAXA));
  const g = new Gravacao(TAXA, 440);
  for (let i = 0; i + 512 <= x.length; i += 512) g.receber(x.subarray(i, i + 512), T0 - 1 + i / TAXA);
  return g;
}
const inteira = (fim: number): Passagem[] => [{ t0: T0, t1: T0 + fim, s0: 0, velocidade: 1 }];
const situacoes = (a: ReturnType<typeof avaliar>) => [...a.notas.values()].map((v) => v.situacao);
const AGBC = ["A4", "G4", "B4", "C5"];
const certo = (): Tocada[] => [69, 67, 71, 72].map((midi, i) => ({ midi, de: i, ate: i + 0.95 }));

describe("certo e errado", () => {
  test("execução certa, com o atraso do aparelho descontado", () => {
    const a = avaliar(musica(AGBC), inteira(4), gravar(certo(), 4).escutas);
    expect(situacoes(a)).toEqual(["certa", "certa", "certa", "certa"]);
    expect(a.atrasoGeral).toBeGreaterThan(0.05);
    expect(a.atrasoGeral).toBeLessThan(0.12);
  });
  test("nota trocada, desafinada e não tocada são distinguidas", () => {
    const sons = certo();
    sons[1]!.midi = 69;
    sons[2]!.midi = 71.4;
    sons.pop();
    const a = avaliar(musica(AGBC), inteira(4), gravar(sons, 4).escutas, 0.08);
    expect(situacoes(a)).toEqual(["certa", "errada", "desafinada", "ausente"]);
    expect(a.notas.get(1)!.ouvida).toBe(69);
    expect(a.notas.get(2)!.cents).toBeCloseTo(40, -1);
    expect(contar(a)).toMatchObject({ certa: 1, julgadas: 4 });
  });
  test("nota certa que entra tarde é do tempo, não da altura", () => {
    const sons = certo();
    sons[2]!.de += 0.3;
    const a = avaliar(musica(AGBC), inteira(4), gravar(sons, 4).escutas);
    expect(situacoes(a)).toEqual(["certa", "certa", "fora-do-tempo", "certa"]);
    expect(a.notas.get(2)!.atraso).toBeCloseTo(0.3, 1);
  });
  test("silêncio nunca vira acerto", () => {
    const a = avaliar(musica(AGBC), inteira(4), gravar([], 4).escutas);
    expect(situacoes(a)).toEqual(["ausente", "ausente", "ausente", "ausente"]);
  });
  test("colcheias a 120 BPM e nota repetida", () => {
    const m = musica(["A4", "A4", "B4", "C5", "D5", "C5", "B4", "A4"], "colcheia", 120);
    const sons = [69, 69, 71, 72, 74, 72, 71, 69].map((midi, i) => ({ midi, de: i / 4, ate: i / 4 + 0.24 }));
    const a = avaliar(m, inteira(2), gravar(sons, 2).escutas);
    expect(situacoes(a)).toEqual(Array(8).fill("certa"));
    expect(a.notas.get(1)!.atraso).toBeNull();
  });
  test("rápido demais para medir fica incerto; oitava trocada também", () => {
    const m = musica(Array(16).fill("A4"), "semicolcheia", 200);
    expect(new Set(situacoes(avaliar(m, inteira(1.2), gravar([{ midi: 69, de: 0, ate: 1.2 }], 1.2).escutas))))
      .toEqual(new Set(["incerta"]));
    const sons = certo();
    sons[0]!.midi = 81;
    expect(situacoes(avaliar(musica(AGBC), inteira(4), gravar(sons, 4).escutas))[0]).toBe("incerta");
  });
  test("clique do metrônomo no microfone não conta como nota", () => {
    const cliques = [0, 1, 2, 3].map((de) => ({ midi: de ? 86 : 93, de, ate: de + 0.05 }));
    const m = musica(["A4", "G4", "B4", "C5", "A4", "G4", "B4", "C5"], "colcheia", 60);
    const a = avaliar(m, inteira(4), gravar(cliques, 4).escutas, 0.08, true);
    expect(situacoes(a)).toEqual(Array(8).fill("ausente"));
  });
  test("ao repetir, vale a última vez; trecho interrompido não é julgado", () => {
    const sons = certo();
    sons[0]!.midi = 67;
    const g = gravar([...sons, ...certo().map((s) => ({ ...s, de: s.de + 4, ate: s.ate + 4 }))], 8);
    const vezes = (t1: number): Passagem[] => [
      ...inteira(4), { t0: T0 + 4, t1, s0: 0, velocidade: 1 },
    ];
    expect(situacoes(avaliar(musica(AGBC), vezes(T0 + 8), g.escutas))[0]).toBe("certa");
    expect(situacoes(avaliar(musica(AGBC), vezes(T0 + 4.5), g.escutas))[0]).toBe("errada");
  });
});

test("arquivo .wav tem cabeçalho certo e salta as pausas", async () => {
  const g = new Gravacao(1000, 440);
  g.receber(new Float32Array(500).fill(0.5), 5);
  g.receber(new Float32Array(500).fill(-2), 20);
  expect(g.segundos).toBe(1);
  expect(g.posicaoNoArquivo(5.25)).toBeCloseTo(0.25);
  expect(g.posicaoNoArquivo(12)).toBeCloseTo(0.5);
  expect(g.posicaoNoArquivo(20.1)).toBeCloseTo(0.6);
  expect(g.posicaoNoArquivo(99)).toBe(1);
  const bytes = await new Promise<Uint8Array>((pronto) => {
    const leitor = new FileReader();
    leitor.onload = () => pronto(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.readAsArrayBuffer(g.wav());
  });
  const d = new DataView(bytes.buffer);
  expect(String.fromCharCode(...bytes.slice(0, 4), ...bytes.slice(8, 12))).toBe("RIFFWAVE");
  expect([d.getUint32(24, true), d.getUint32(40, true), bytes.length]).toEqual([1000, 2000, 2044]);
  expect([d.getInt16(44, true), d.getInt16(44 + 1000, true)]).toEqual([16384, -32767]);
});

describe("recompensas", () => {
  const com = (lista: Situacao[]): Avaliacao => ({
    atrasoGeral: 0, desvioGeral: null,
    notas: new Map(lista.map((situacao, k) => [k, {
      situacao, ouvida: null, cents: null, atraso: null, inicio: k, fim: k + 1,
    }])),
  });
  const vezes = (n: number, s: Situacao) => Array<Situacao>(n).fill(s);
  test("a sequência quebra no erro e atravessa a nota incerta", () => {
    expect(contarSequencia(com([]))).toEqual({ atual: 0, maior: 0 });
    expect(contarSequencia(com([...vezes(5, "certa"), "errada", "certa", "incerta", "certa"])))
      .toEqual({ atual: 2, maior: 5 });
    expect(contarSequencia(com([...vezes(3, "certa"), "ausente"]))).toEqual({ atual: 0, maior: 3 });
  });
  test("estrelas por proporção de acertos; trecho curto não ganha nem perde", () => {
    expect(estrelas(com(vezes(7, "certa")))).toBeNull();
    expect(estrelas(com(vezes(20, "certa")))).toBe(3);
    expect(estrelas(com([...vezes(17, "certa"), ...vezes(3, "errada")]))).toBe(2);
    expect(estrelas(com([...vezes(12, "certa"), ...vezes(8, "ausente")]))).toBe(1);
    expect(estrelas(com(vezes(20, "ausente")))).toBe(0);
  });
});
