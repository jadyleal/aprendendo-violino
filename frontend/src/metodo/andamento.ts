/** Contas do andamento na trilha: progresso por nível e o que treinar hoje. */

import type { AndamentoLicao } from "../api";
import { LICOES, type Licao, type Nivel, licoesDe } from "./niveis";

export type Andamentos = ReadonlyMap<string, AndamentoLicao>;

export const feitasEm = (n: Nivel, a: Andamentos) => licoesDe(n).filter((l) => a.get(l.id)?.pronta).length;
/** De 0 a 1. */
export const progressoDe = (n: Nivel, a: Andamentos) => feitasEm(n, a) / licoesDe(n).length;

export interface Hoje {
  /** Primeira que ainda não está pronta, na ordem do livro; nula com tudo pronto. */
  atual: { nivel: Nivel; licao: Licao } | null;
  /** Pronta, com música, e há mais tempo sem treino. */
  rever: { licao: Licao; partitura: number } | null;
}

export function planejarHoje(a: Andamentos): Hoje {
  const atual = LICOES.find(({ licao }) => !a.get(licao.id)?.pronta) ?? null;
  const prontas = LICOES.flatMap(({ licao }) => {
    const x = a.get(licao.id);
    return x?.pronta && x.partitura !== null ? [{ licao, partitura: x.partitura, quando: x.ultimo_treino ?? "" }] : [];
  });
  const [antiga] = prontas.sort((x, y) => (x.quando < y.quando ? -1 : x.quando > y.quando ? 1 : 0));
  return { atual, rever: antiga ? { licao: antiga.licao, partitura: antiga.partitura } : null };
}

/** Lições vizinhas, na ordem sugerida. */
export function vizinhas(id: string) {
  const k = LICOES.findIndex((x) => x.licao.id === id);
  return { anterior: LICOES[k - 1]?.licao ?? null, proxima: LICOES[k + 1]?.licao ?? null };
}
