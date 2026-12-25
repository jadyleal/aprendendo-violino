/**
 * Compara o que o microfone ouviu com o que está escrito. Só julga o que mediu:
 * nota curta demais ou som confuso vira "incerta", nunca certa ou errada.
 */

import type { Execucao, NotaExecucao } from "../musica/execucao";
import type { Passagem } from "./transporte";

/** O que se ouviu em um instante do relógio de áudio. Sem nota clara, midi é nulo. */
export interface Escuta { t: number; midi: number | null }

export type Situacao = "certa" | "desafinada" | "fora-do-tempo" | "errada" | "ausente" | "incerta";

export interface Veredito {
  situacao: Situacao;
  /** Nota ouvida, arredondada, quando não era a escrita. */
  ouvida: number | null;
  /** Centésimos de semitom: positivo é alto. */
  cents: number | null;
  /** Segundos em relação ao pulso, já sem o atraso geral; nulo se o ataque não apareceu. */
  atraso: number | null;
  /** Instante do relógio de áudio em que a nota foi tocada. */
  inicio: number;
  fim: number;
}

export interface Avaliacao {
  /** Pelo índice em execucao.notas; notas não tocadas ficam de fora. */
  notas: Map<number, Veredito>;
  /** Atraso geral, do computador e de quem toca, descontado antes de julgar o tempo. */
  atrasoGeral: number;
  /** Quanto o violino todo está alto ou baixo; nulo com poucas notas. */
  desvioGeral: number | null;
}

/** Até aqui conta como afinado: um terço de semitom, pouco mais do que se nota de ouvido. */
export const TOLERANCIA_CENTS = 30;
export const TOLERANCIA_TEMPO = 0.12;
const MINIMO_NOTA = 0.09;
const MINIMO_ESCUTAS = 3;
const MINIMO_PARA_GERAL = 4;
/** Sons do metrônomo (Lá6, Ré6 e Lá5): vazam da caixa para o microfone. */
const CLIQUES = [93, 86, 81];
const DURACAO_CLIQUE = 0.1;
const EPS = 1e-6;

const mediana = (v: number[]) => {
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

/** Índice da primeira escuta em t ou depois. */
function desde(escutas: Escuta[], t: number): number {
  let a = 0;
  let b = escutas.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (escutas[m]!.t < t) a = m + 1;
    else b = m;
  }
  return a;
}

interface Tocada { k: number; nota: NotaExecucao; a: number; b: number; anterior: NotaExecucao | null; recuo: number }

/** Notas inteiras de cada passagem, com início e fim no relógio de áudio. A última vez vale. */
function listarTocadas(x: Execucao, passagens: Passagem[]): Tocada[] {
  const porNota = new Map<number, Tocada>();
  for (const p of passagens) {
    const real = (s: number) => p.t0 + (s - p.s0) / p.velocidade;
    x.notas.forEach((nota, k) => {
      if (nota.inicio < p.s0 - EPS || real(nota.fim) > p.t1 + 1e-3) return;
      const previa = x.notas[k - 1];
      const anterior = previa && previa.inicio >= p.s0 - EPS && nota.inicio - previa.fim < EPS ? previa : null;
      const recuo = anterior ? Math.min(0.3, 0.6 * (anterior.fim - anterior.inicio) / p.velocidade) : 0.3;
      porNota.set(k, { k, nota, a: real(nota.inicio), b: real(nota.fim), anterior, recuo });
    });
  }
  return [...porNota.values()];
}

/** Momento em que a nota escrita começa a soar; nulo se ela já soava ou não apareceu. */
function acharAtaque(escutas: Escuta[], n: Tocada, atraso: number): number | null {
  // Repetir a mesma nota não muda a altura: não dá para ver onde a segunda começa.
  if (n.anterior?.midi === n.nota.midi) return null;
  const bate = (e: Escuta | undefined) => !!e && e.midi !== null && Math.abs(e.midi - n.nota.midi) <= 0.6;
  const i0 = desde(escutas, n.a + atraso - n.recuo);
  if (bate(escutas[i0]) && bate(escutas[i0 + 1])) return null;
  for (let i = i0; i < escutas.length && escutas[i]!.t < n.b + atraso; i++)
    if (bate(escutas[i]) && bate(escutas[i + 1]) && bate(escutas[i + 2])) return escutas[i]!.t;
  return null;
}

/**
 * @param atrasoInicial Segundos entre o pulso e sua volta pelo microfone, informados pelo navegador.
 * @param cliques Se o metrônomo soava, para não o confundir com o violino.
 */
export function avaliar(
  x: Execucao, passagens: Passagem[], escutas: Escuta[], atrasoInicial = 0, cliques = false,
): Avaliacao {
  const tocadas = listarTocadas(x, passagens);
  const desvios = tocadas.flatMap((n) => {
    const t = acharAtaque(escutas, n, atrasoInicial);
    return t === null ? [] : [t - n.a];
  });
  const atrasoGeral = desvios.length >= MINIMO_PARA_GERAL
    ? Math.max(-0.2, Math.min(0.5, mediana(desvios))) : atrasoInicial;
  const pulsos = cliques ? passagens.flatMap((p) => x.pulsos
    .map(({ tempo }) => ({ t: p.t0 + (tempo - p.s0) / p.velocidade, tempo }))
    .filter(({ t, tempo }) => tempo >= p.s0 - EPS && t < p.t1).map(({ t }) => t)) : [];
  const ehClique = (e: Escuta) => e.midi !== null
    && CLIQUES.some((c) => Math.abs(c - e.midi!) < 0.5)
    // O som volta com o atraso do aparelho; o de quem toca não conta aqui.
    && pulsos.some((t) => e.t > t + atrasoInicial - 0.05 && e.t < t + atrasoInicial + DURACAO_CLIQUE + 0.1);

  const ouvidoAte = escutas.at(-1)?.t ?? -Infinity;
  const notas = new Map<number, Veredito>();
  for (const n of tocadas) {
    const [a, b] = [n.a + atrasoGeral, n.b + atrasoGeral];
    // Ao vivo: o fim desta nota ainda não chegou.
    if (b > ouvidoAte + 0.1) continue;
    notas.set(n.k, julgar(n, a, b));
  }

  function julgar(n: Tocada, a: number, b: number): Veredito {
    const alvo = n.nota.midi;
    const v: Veredito = { situacao: "incerta", ouvida: null, cents: null, atraso: null, inicio: a, fim: b };
    const duracao = b - a;
    if (duracao < MINIMO_NOTA) return v;
    const ataque = acharAtaque(escutas, n, atrasoGeral);
    if (ataque !== null) v.atraso = ataque - a;
    const inicio = Math.max(a, ataque ?? a) + 0.12 * duracao;
    const fim = b - 0.12 * duracao;
    const janela: Escuta[] = [];
    // Quem entrou no finzinho deixa pouco miolo: usa o que houver depois do ataque.
    for (let i = desde(escutas, Math.min(inicio, fim - 0.03)); i < escutas.length && escutas[i]!.t <= fim; i++) {
      const e = escutas[i]!;
      if (CLIQUES.includes(alvo) || !ehClique(e)) janela.push(e);
    }
    if (janela.length < MINIMO_ESCUTAS) return v;
    const soando = janela.flatMap((e) => (e.midi === null ? [] : [e.midi]));
    if (soando.length < janela.length * 0.25) return { ...v, situacao: "ausente", atraso: null };
    const certas = soando.filter((m) => Math.abs(m - alvo) <= 0.5);
    if (certas.length >= soando.length * 0.5 && certas.length >= MINIMO_ESCUTAS - 1) {
      v.cents = Math.round(mediana(certas.map((m) => m - alvo)) * 100);
      v.situacao = Math.abs(v.cents) > TOLERANCIA_CENTS ? "desafinada"
        : v.atraso !== null && Math.abs(v.atraso) > TOLERANCIA_TEMPO ? "fora-do-tempo" : "certa";
      return v;
    }
    const contagem = new Map<number, number>();
    for (const m of soando) contagem.set(Math.round(m), (contagem.get(Math.round(m)) ?? 0) + 1);
    const [ouvida, vezes] = [...contagem].reduce((p, q) => (q[1] > p[1] ? q : p));
    // Oitava trocada costuma ser engano da medição, não de quem toca.
    if (vezes < soando.length * 0.5 || (ouvida - alvo) % 12 === 0) return v;
    return { ...v, situacao: "errada", ouvida, atraso: null };
  }

  const cents = [...notas.values()].flatMap((v) => (v.cents === null ? [] : [v.cents]));
  return {
    notas, atrasoGeral,
    desvioGeral: cents.length >= MINIMO_PARA_GERAL ? Math.round(mediana(cents)) : null,
  };
}

export function contar(a: Avaliacao): Record<Situacao, number> & { julgadas: number } {
  const r = {
    certa: 0, desafinada: 0, "fora-do-tempo": 0, errada: 0, ausente: 0, incerta: 0, julgadas: 0,
  };
  for (const { situacao } of a.notas.values()) {
    r[situacao]++;
    if (situacao !== "incerta") r.julgadas++;
  }
  return r;
}
