import { describe, expect, test } from "vitest";
import { digitar } from "../musica/digitacao";
import { SILENCIO, alternarLigadura, colocar, criarConteudo } from "../musica/edicao";
import { type NivelPulso, criarExecucao, criarMapa, indiceEm } from "../musica/execucao";
import type { Altura, Conteudo } from "../musica/tipos";
import { transpor } from "../musica/transposicao";
import { batidaEm, listarTempos } from "./batida";
import { lerPreferencias } from "./preferencias";
import { type Saida, Transporte } from "./transporte";

const LA: Altura = { letra: "A", alteracao: 0, oitava: 4 };
const SI: Altura = { letra: "B", alteracao: 0, oitava: 4 };

function musica(tempos = 4, unidade = 4, quantidade = 2, bpm = 60): Conteudo {
  return criarConteudo({
    titulo: "T", compositor: null, tempos, unidade, quintas: 0, modo: "maior", bpm, quantidade,
  });
}
/** 4/4 a 60 BPM, uma semínima por segundo: Lá Si Lá Si | Lá Si Lá Si */
function seminimas(): Conteudo {
  let m = musica();
  for (const c of [0, 1])
    for (const i of [0, 1, 2, 3])
      m = colocar(m, c, i, { ...SILENCIO, altura: i % 2 ? SI : LA }, "seminima", 0);
  return m;
}
const executar = (m: Conteudo) => criarExecucao(m, digitar(m.compassos));

class SaidaFalsa implements Saida {
  t = 100;
  atraso = 0;
  notas: { midi: number; inicio: number; fim: number }[] = [];
  cliques: { inicio: number; nivel: NivelPulso; contagem: boolean }[] = [];
  agora() { return this.t; }
  latencia() { return this.atraso; }
  nota(midi: number, inicio: number, fim: number) { this.notas.push({ midi, inicio, fim }); }
  clique(inicio: number, nivel: NivelPulso, contagem: boolean) {
    this.cliques.push({ inicio, nivel, contagem });
  }
  /** Como o som real: o que ainda não começou deixa de existir. */
  silenciar() {
    this.notas = this.notas.filter((n) => n.inicio < this.t)
      .map((n) => ({ ...n, fim: Math.min(n.fim, this.t) }));
    this.cliques = this.cliques.filter((c) => c.inicio < this.t);
  }
}

/** Avança o relógio em passos irregulares, como um temporizador de navegador. */
function correr(t: Transporte, s: SaidaFalsa, segundos: number) {
  const fim = s.t + segundos;
  for (let k = 0; s.t < fim; k++) {
    s.t = Math.min(fim, s.t + [0.025, 0.04, 0.17, 0.016][k % 4]!);
    t.atualizar();
  }
}
const iniciar = (m = seminimas(), contagem = false) => {
  const s = new SaidaFalsa();
  const t = new Transporte(executar(m), s);
  t.tocar(contagem);
  return { s, t, t0: 100.08 };
};
const relativos = (s: SaidaFalsa, t0: number) => s.notas.map((n) => +(n.inicio - t0).toFixed(6));

describe("linha do tempo", () => {
  test("mapa soma os trechos de andamento", () => {
    const mapa = criarMapa([
      { tick: 0, bpm: 60, pulso: 10080 }, { tick: 20160, bpm: 120, pulso: 10080 },
      { tick: 40320, bpm: 60, pulso: 15120 },
    ]);
    expect(mapa(10080)).toBe(1);
    expect(mapa(20160)).toBe(2);
    expect(mapa(40320)).toBe(3);
    expect(mapa(40320 + 15120)).toBe(4);
  });
  test("prolongamento não reataca, mesmo entre compassos", () => {
    let m = musica();
    m = colocar(m, 0, 0, { ...SILENCIO, altura: LA }, "semibreve", 0);
    m = colocar(m, 1, 0, { ...SILENCIO, altura: LA }, "minima", 0);
    const x = executar(alternarLigadura(m, 0, 0));
    expect(x.notas.map((n) => [n.inicio, n.fim])).toEqual([[0, 6]]);
    expect(x.eventos).toHaveLength(3);
  });
  test("metrônomo em compasso simples, composto e com anacruse", () => {
    const niveis = (m: Conteudo) => executar(m).pulsos.map((p) => `${p.tempo}${p.nivel[0]}`);
    expect(niveis(musica(3, 4, 1))).toEqual(["0f", "0.5s", "1p", "1.5s", "2p", "2.5s"]);
    // 6/8: dois pulsos de semínima pontuada, três colcheias em cada.
    const composto = executar(musica(6, 8, 1)).pulsos;
    expect(composto.map((p) => p.nivel[0]).join("")).toBe("fsspss");
    expect(composto[3]!.tempo).toBeCloseTo(1, 9);
    const m = musica(4, 4, 1);
    const c = m.compassos[0]!;
    m.compassos = [{ ...c, duracao: 10080, eventos: [{ ...c.eventos[0]!, figura: "seminima", duracao: 10080 }] }, c];
    expect(niveis(m).slice(0, 3)).toEqual(["0p", "0.5s", "1f"]);
  });
  test("índice do item em curso", () => {
    const itens = [{ inicio: 0 }, { inicio: 1 }, { inicio: 2 }];
    expect([-1, 0, 0.99, 1, 5].map((t) => indiceEm(itens, t))).toEqual([-1, 0, 0, 1, 2]);
  });
});

describe("transporte", () => {
  test("agenda cada nota uma vez, na hora certa, e para no fim", () => {
    const { s, t, t0 } = iniciar();
    correr(t, s, 9);
    expect(relativos(s, t0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(t.tocando).toBe(false);
    t.tocar(false);
    expect(t.posicao().tempo).toBe(0);
  });
  test("a contagem dura um compasso, acompanha a velocidade e não toca notas", () => {
    const s = new SaidaFalsa();
    const t = new Transporte(executar(seminimas()), s);
    t.definirVelocidade(0.5);
    t.tocar(true);
    expect(t.posicao().contagem).toBe(1);
    correr(t, s, 6.2);
    expect(t.posicao().contagem).toBe(4);
    expect(s.cliques.filter((c) => c.contagem).map((c) => +(c.inicio - 100.08).toFixed(6))).toEqual([0, 2, 4, 6]);
    correr(t, s, 2.5);
    expect(s.notas[0]!.inicio).toBeCloseTo(108.08, 6);
  });
  test("a posição segue o que se ouve, descontando a latência", () => {
    const { s, t } = iniciar();
    s.atraso = 0.2;
    correr(t, s, 2.08);
    expect(t.posicao().tempo).toBeCloseTo(1.8, 6);
  });
  test("1000 repetições de um compasso sem deriva, sem falta e sem repetição", () => {
    const { s, t, t0 } = iniciar();
    t.definirLoop({ inicio: 4, fim: 8 });
    const base = s.notas.at(-1)!.inicio;
    s.notas = [];
    correr(t, s, 4000);
    const esperadas = Math.floor((s.t + 0.3 - base) / 1);
    expect(Math.abs(s.notas.length - esperadas)).toBeLessThanOrEqual(1);
    const pior = Math.max(...s.notas.map((n, k) => Math.abs(n.inicio - s.notas[0]!.inicio - k)));
    expect(pior).toBeLessThan(1e-6);
    expect(base).toBeGreaterThanOrEqual(t0);
  });
  test("loop recorta a nota que passa do fim", () => {
    let m = musica();
    m = colocar(m, 0, 0, { ...SILENCIO, altura: LA }, "semibreve", 0);
    m = colocar(m, 1, 0, { ...SILENCIO, altura: LA }, "semibreve", 0);
    const s = new SaidaFalsa();
    const t = new Transporte(executar(alternarLigadura(m, 0, 0)), s);
    t.definirLoop({ inicio: 4, fim: 8 });
    t.tocar(false);
    correr(t, s, 5);
    // O loop começa no meio da nota longa: ela soa pelo resto do trecho.
    expect(s.notas.slice(0, 2).map((n) => +(n.fim - n.inicio).toFixed(6))).toEqual([4, 4]);
  });
  test("mudar a velocidade no meio preserva a posição e o tempo das próximas notas", () => {
    const { s, t } = iniciar();
    correr(t, s, 1.58);
    const antes = t.posicao().tempo;
    t.definirVelocidade(0.5);
    expect(t.posicao().tempo).toBeCloseTo(antes, 6);
    correr(t, s, 1.2);
    const proxima = s.notas.at(-1)!;
    expect(proxima.midi).toBe(69);
    // Faltava 0,5 s de música: 1 s real na metade da velocidade.
    expect(proxima.inicio).toBeCloseTo(101.58 + 0.08 + 1, 6);
  });
  test("mudar o tom tocando mantém a posição e troca só a altura", () => {
    const { s, t } = iniciar();
    correr(t, s, 1.58);
    const antes = t.posicao().tempo;
    t.definirExecucao(executar(transpor(seminimas(), 2)));
    expect(t.tocando).toBe(true);
    expect(t.posicao().tempo).toBeCloseTo(antes, 6);
    correr(t, s, 1.2);
    // Lá e Si, um tom acima.
    expect(s.notas.slice(-2).map((n) => n.midi)).toEqual([73, 71]);
    expect(s.notas.at(-1)!.inicio).toBeCloseTo(101.58 + 0.08 + 0.5, 6);
  });
  test("pausar cancela o agendado e retoma no mesmo ponto", () => {
    const { s, t } = iniciar();
    correr(t, s, 0.9);
    t.pausar();
    expect(s.notas).toHaveLength(1);
    const onde = t.posicao().tempo;
    s.t += 50;
    expect(t.posicao().tempo).toBe(onde);
    t.tocar(false);
    // Retoma o resto do Lá e já agenda o Si seguinte.
    expect(s.notas.slice(1).map((n) => n.midi)).toEqual([69, 71]);
    expect(s.notas[1]!.fim - s.notas[1]!.inicio).toBeCloseTo(1 - onde, 6);
  });
  test("aba travada por segundos não solta cliques atrasados", () => {
    const { s, t } = iniciar();
    s.cliques = [];
    s.t += 3.3;
    t.atualizar();
    expect(s.cliques.every((c) => c.inicio >= s.t)).toBe(true);
  });
});

test("preferências inválidas voltam ao padrão", () => {
  const p = lerPreferencias('{"velocidade":900,"a4":442,"modo":"x","metronomo":"sim","extra":1}');
  expect(p).toMatchObject({ velocidade: 100, a4: 442, modo: "continuo", metronomo: true });
  expect(p).not.toHaveProperty("extra");
  expect(lerPreferencias("{quebrado").velocidade).toBe(100);
});

describe("metrônomo desenhado e passagens", () => {
  test("cada tempo do compasso, com contagem e fase", () => {
    const x = executar(seminimas());
    const tempos = listarTempos(x);
    expect(tempos).toHaveLength(8);
    expect(batidaEm(x, tempos, { tempo: 5.25, contagem: null, fase: 0 }))
      .toEqual({ indice: 1, total: 4, fase: 0.25 });
    expect(batidaEm(x, tempos, { tempo: 0, contagem: 3, fase: 0.5 }))
      .toEqual({ indice: 2, total: 4, fase: 0.5 });
  });
  test("em 6/8 o pêndulo marca dois tempos", () => {
    expect(listarTempos(executar(musica(6, 8, 1))).map((t) => t.indice)).toEqual([0, 1]);
  });
  test("a contagem informa a fração do tempo", () => {
    const { s, t } = iniciar(seminimas(), true);
    correr(t, s, 1.58);
    expect(t.posicao().contagem).toBe(2);
    expect(t.posicao().fase).toBeCloseTo(0.5, 1);
  });
  test("passagens situam o que tocou, com pausa, salto e velocidade", () => {
    const { s, t, t0 } = iniciar();
    correr(t, s, 2.08);
    t.pausar();
    s.t += 10;
    t.definirVelocidade(0.5);
    t.irPara(4);
    t.tocar(false);
    correr(t, s, 1);
    expect(t.passagens).toHaveLength(2);
    expect(t.passagens[0]).toMatchObject({ s0: 0, velocidade: 1 });
    expect(t.passagens[0]!.t0).toBeCloseTo(t0);
    expect(t.passagens[0]!.t1).toBeCloseTo(102.08);
    expect(t.passagens[1]).toMatchObject({ s0: 4, velocidade: 0.5 });
    expect(t.passagens[1]!.t0).toBeCloseTo(112.16);
  });
});
