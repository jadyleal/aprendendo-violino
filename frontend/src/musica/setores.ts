/** Divide uma importação em setores: trechos curtos da foto, para conferir um de cada vez. */

import type { Lugar } from "./importar";
import type { Compasso } from "./tipos";

const MAX_COMPASSOS = 4;

export interface Setor {
  /** Nulo quando não se sabe onde o trecho está na foto. */
  lugar: Lugar | null;
}

/** Um setor nunca passa de uma linha para outra. */
export function dividirEmSetores(
  compassos: Compasso[], lugares: (Lugar | null)[],
): { setores: Setor[]; compassos: Compasso[] } {
  const linhas: number[][] = [];
  const mesma = (a: Lugar | null | undefined, b: Lugar | null | undefined) =>
    a?.pagina === b?.pagina && a?.linha === b?.linha;
  compassos.forEach((_, c) => {
    if (c === 0 || !mesma(lugares[c], lugares[c - 1])) linhas.push([]);
    linhas.at(-1)!.push(c);
  });
  const setores: Setor[] = [];
  const setorDe: number[] = [];
  for (const linha of linhas) {
    const partes = Math.ceil(linha.length / MAX_COMPASSOS);
    for (let k = 0; k < partes; k++) {
      const trecho = linha.slice(
        Math.round((k * linha.length) / partes), Math.round(((k + 1) * linha.length) / partes));
      const primeiro = lugares[trecho[0]!];
      const ultimo = lugares[trecho.at(-1)!];
      for (const c of trecho) setorDe[c] = setores.length;
      setores.push({ lugar: primeiro && ultimo ? { ...primeiro, fim: ultimo.fim } : null });
    }
  }
  return { setores, compassos: compassos.map((c, k) => ({ ...c, setor: setorDe[k]! })) };
}

/** Os compassos de cada setor como estão agora; os que ficaram vazios saem. */
export function compassosPorSetor(compassos: Compasso[]): Map<number, number[]> {
  const mapa = new Map<number, number[]>();
  compassos.forEach(({ setor }, c) => {
    if (setor !== undefined) mapa.set(setor, [...(mapa.get(setor) ?? []), c]);
  });
  return mapa;
}
