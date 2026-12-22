/**
 * Transforma a partitura em uma linha do tempo em segundos, no andamento escrito.
 * A velocidade de treino é aplicada depois, pelo transporte.
 */

import { midi } from "./alturas";
import type { NotaDigitada } from "./digitacao";
import { TICKS_SEMINIMA, duracaoDoCompasso, ehComposto, pulsoDoCompasso } from "./tempo";
import type { Altura, Andamento, Conteudo } from "./tipos";

/** Nota como soa: prolongamentos já somados, sem novo ataque. */
export interface NotaExecucao {
  inicio: number;
  fim: number;
  midi: number;
  altura: Altura;
  digitada: NotaDigitada | null;
  c: number;
  i: number;
}

export interface EventoExecucao { inicio: number; c: number; i: number }
export type NivelPulso = "forte" | "pulso" | "subdivisao";
export interface Pulso { tempo: number; nivel: NivelPulso }
export interface CompassoExecucao {
  inicio: number;
  fim: number;
  /** Pulsos de um compasso cheio e a duração de cada um, para a contagem. */
  pulsos: number;
  duracaoPulso: number;
}

export interface Execucao {
  notas: NotaExecucao[];
  /** Todos os eventos escritos, inclusive pausas e prolongamentos. */
  eventos: EventoExecucao[];
  pulsos: Pulso[];
  compassos: CompassoExecucao[];
  duracao: number;
}

const segundosPorTick = (a: Andamento) => 60 / (a.bpm * a.pulso);

/** Converte ticks absolutos em segundos, somando cada trecho de andamento. */
export function criarMapa(andamentos: Andamento[]): (tick: number) => number {
  let tempo = 0;
  const trechos = andamentos.map((a, k) => {
    const anterior = andamentos[k - 1];
    if (anterior) tempo += (a.tick - anterior.tick) * segundosPorTick(anterior);
    return { tick: a.tick, tempo, fator: segundosPorTick(a) };
  });
  return (tick) => {
    let atual = trechos[0]!;
    for (const t of trechos) if (t.tick <= tick) atual = t;
    return atual.tempo + (tick - atual.tick) * atual.fator;
  };
}

export function criarExecucao(
  conteudo: Conteudo, digitacoes: (NotaDigitada | null)[][],
): Execucao {
  const segundos = criarMapa(conteudo.andamentos);
  const x: Execucao = { notas: [], eventos: [], pulsos: [], compassos: [], duracao: 0 };
  let absoluto = 0;
  let prolongando = false;

  conteudo.compassos.forEach((compasso, c) => {
    const fimTick = absoluto + compasso.duracao;
    const pulso = pulsoDoCompasso(compasso.tempos, compasso.unidade);
    const cheio = duracaoDoCompasso(compasso.tempos, compasso.unidade);
    x.compassos.push({
      inicio: segundos(absoluto), fim: segundos(fimTick), pulsos: Math.round(cheio / pulso),
      duracaoPulso: segundos(absoluto + pulso) - segundos(absoluto),
    });
    // Compasso incompleto (anacruse) começa no meio da contagem, não no tempo 1.
    const falta = cheio - compasso.duracao;
    const passo = ehComposto(compasso.tempos, compasso.unidade)
      ? pulso / 3 : Math.min(pulso / 2, TICKS_SEMINIMA);
    for (let t = 0; t < cheio; t += passo) {
      if (t < falta) continue;
      x.pulsos.push({
        tempo: segundos(absoluto + t - falta),
        nivel: t === 0 ? "forte" : t % pulso === 0 ? "pulso" : "subdivisao",
      });
    }
    compasso.eventos.forEach((e, i) => {
      const inicio = segundos(absoluto + e.inicio);
      const fim = segundos(absoluto + e.inicio + e.duracao);
      x.eventos.push({ inicio, c, i });
      if (e.altura) {
        if (prolongando) x.notas.at(-1)!.fim = fim;
        else
          x.notas.push({
            inicio, fim, midi: midi(e.altura), altura: e.altura,
            digitada: digitacoes[c]?.[i] ?? null, c, i,
          });
      }
      prolongando = e.ligada;
    });
    absoluto = fimTick;
  });
  x.duracao = segundos(absoluto);
  return x;
}

/** Índice do último item que já começou em t; -1 se nenhum. */
export function indiceEm(itens: { inicio: number }[], t: number): number {
  let a = 0;
  let b = itens.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (itens[m]!.inicio <= t + 1e-6) a = m + 1;
    else b = m;
  }
  return a - 1;
}
