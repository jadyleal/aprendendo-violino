/** Contas do afinador: que corda soa, quanto falta e quando ela está firme no lugar. Sem microfone nem tela. */

import { midi } from "../musica/alturas";
import { CORDAS } from "../musica/digitacao";
import { detectarHz, hzParaMidi } from "../treino/afinador";

export const SOLTAS = CORDAS.map((c) => midi(c.solta));

/** Mais longa que a do treino: aqui importa a precisão, não a rapidez. */
const JANELA_S = 0.085;
/** Uma corda Sol frouxa desce quase uma oitava; acima do Mi não há corda solta. */
const HZ_MIN = 95;
const HZ_MAX = 1100;
/** Leituras na mediana: o ataque da corda soa alto por um instante e não pode mandar no ponteiro. */
const MEDIANA = 9;
/** Sem som por este tempo, a próxima nota começa do zero. */
const ESQUECER_S = 0.25;
/** Em semitons: até aqui a corda está afinada. */
export const TOLERANCIA = 0.05;
/** Tempo seguido dentro da tolerância para dar a corda por afinada. */
const FIRME_S = 0.6;
/** Mais longe que isto de todas as cordas, não é uma corda solta do violino. */
const LONGE = 7;
/** Acima disto vale a cravelha; abaixo, o microafinador. */
export const PARA_CRAVELHA = 0.5;

export interface Leitura {
  /** De 0 (Sol) a 3 (Mi). */
  corda: number;
  hz: number;
  /** Semitons até o som certo: negativo é grave. */
  desvio: number;
  /** Ficou no lugar pelo tempo pedido. */
  firme: boolean;
  /** Com a corda escolhida à mão, o som é o de outra corda. */
  outra: number | null;
}

const cordaMaisProxima = (m: number) =>
  SOLTAS.reduce((melhor, s, k) => (Math.abs(m - s) < Math.abs(m - SOLTAS[melhor]!) ? k : melhor), 0);

export function lerAltura(hz: number, a4: number, fixa: number | null): Omit<Leitura, "firme"> | null {
  const m = hzParaMidi(hz, a4);
  const perto = cordaMaisProxima(m);
  const corda = fixa ?? perto;
  const desvio = m - SOLTAS[corda]!;
  if (fixa === null && Math.abs(desvio) > LONGE) return null;
  return { corda, hz, desvio, outra: corda !== perto && Math.abs(m - SOLTAS[perto]!) < 1 ? perto : null };
}

/** Força do som em uma frequência (Goertzel, com janela de Hann para as vizinhas não vazarem). */
function forca(x: Float32Array, taxa: number, hz: number): number {
  const w = (2 * Math.PI * hz) / taxa;
  const k = 2 * Math.cos(w);
  const passo = (2 * Math.PI) / (x.length - 1);
  let [a, b] = [0, 0];
  for (let i = 0; i < x.length; i++) {
    const s = x[i]! * (0.5 - 0.5 * Math.cos(passo * i)) + k * a - b;
    b = a;
    a = s;
  }
  return a * a + b * b - k * a * b;
}

/**
 * Duas cordas vizinhas, a uma quinta, repetem juntas uma oitava abaixo da mais grave: Lá e Mi soando
 * parecem um Lá3, que mandaria soltar a corda Sol. A diferença é que faltam os harmônicos 1, 5 e 7.
 */
export function duasCordas(x: Float32Array, taxa: number, hz: number): boolean {
  const soma = (hs: number[]) => hs.reduce((s, h) => s + forca(x, taxa, hz * h), 0);
  return soma([1, 5, 7]) < 0.01 * soma([2, 3]);
}

export type Conselho = "afinada" | "apertar" | "soltar";
export const aconselhar = (desvio: number): Conselho =>
  Math.abs(desvio) <= TOLERANCIA ? "afinada" : desvio < 0 ? "apertar" : "soltar";

/** Recebe o som em blocos seguidos e devolve a leitura já alisada. */
export class Medidor {
  private som: Float32Array;
  private cheio = 0;
  private recentes: number[] = [];
  private ultimoSom = -Infinity;
  private noLugar: { corda: number; desde: number } | null = null;

  constructor(private taxa: number) {
    this.som = new Float32Array(Math.round(taxa * JANELA_S));
  }

  limpar() {
    this.cheio = 0;
    this.recentes = [];
    this.noLugar = null;
  }

  /** `t` é a hora do bloco, em segundos. Nulo: nenhuma nota clara agora. */
  receber(x: Float32Array, t: number, a4: number, fixa: number | null): Leitura | null {
    this.som.copyWithin(0, x.length);
    this.som.set(x, this.som.length - x.length);
    this.cheio += x.length;
    if (this.cheio < this.som.length) return null;
    const hz = detectarHz(this.som, this.taxa, HZ_MIN, HZ_MAX);
    if (hz === null || duasCordas(this.som, this.taxa, hz)) {
      if (t - this.ultimoSom > ESQUECER_S) this.recentes = [];
      this.noLugar = null;
      return null;
    }
    this.ultimoSom = t;
    // Outra corda: as leituras da anterior não entram na mediana.
    if (this.recentes.length && Math.abs(12 * Math.log2(hz / this.recentes.at(-1)!)) > 1) this.recentes = [];
    this.recentes.push(hz);
    if (this.recentes.length > MEDIANA) this.recentes.shift();
    if (this.recentes.length < 3) return null;
    const ordem = [...this.recentes].sort((a, b) => a - b);
    const l = lerAltura(ordem[ordem.length >> 1]!, a4, fixa);
    if (!l || Math.abs(l.desvio) > TOLERANCIA) this.noLugar = null;
    else if (this.noLugar?.corda !== l.corda) this.noLugar = { corda: l.corda, desde: t };
    return l && { ...l, firme: this.noLugar !== null && t - this.noLugar.desde >= FIRME_S };
  }
}
