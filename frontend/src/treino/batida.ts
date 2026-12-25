/** Os tempos de cada compasso, para o metrônomo desenhado. */

import { type Execucao, indiceEm } from "../musica/execucao";
import type { Posicao } from "./transporte";

/** Tempo do compasso: indice começa em 0. */
interface Tempo { inicio: number; fim: number; indice: number; total: number }

export interface Batida {
  indice: number;
  total: number;
  /** Quanto já passou deste tempo, de 0 a 1. */
  fase: number;
}

export function listarTempos(x: Execucao): Tempo[] {
  const fortes = x.pulsos.filter((p) => p.nivel !== "subdivisao").map((p) => p.tempo);
  return x.compassos.flatMap((c) => {
    const nele = fortes.filter((t) => t >= c.inicio - 1e-6 && t < c.fim - 1e-6);
    // Na anacruse faltam os primeiros tempos.
    return nele.map((inicio, k) => ({
      inicio, fim: nele[k + 1] ?? c.fim, indice: c.pulsos - nele.length + k, total: c.pulsos,
    }));
  });
}

export function batidaEm(
  x: Execucao, tempos: Tempo[], pos: Pick<Posicao, "tempo" | "contagem" | "fase">,
): Batida | null {
  if (pos.contagem !== null) {
    const c = x.compassos[Math.max(0, indiceEm(x.compassos, pos.tempo))];
    return c ? { indice: pos.contagem - 1, total: c.pulsos, fase: pos.fase } : null;
  }
  const t = tempos[indiceEm(tempos, pos.tempo)];
  if (!t) return null;
  const { indice, total } = t;
  return { indice, total, fase: Math.min(1, Math.max(0, (pos.tempo - t.inicio) / (t.fim - t.inicio))) };
}
