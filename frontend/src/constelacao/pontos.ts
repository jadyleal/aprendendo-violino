/** Onde fica cada estrela da teoria. Sem desenho: só contas. */

import type { Licao } from "../api";
import type { Topico } from "../musica/teoria";

/** Acertos seguidos para acender. O servidor é quem decide; aqui é só para mostrar. */
export const META = 5;

export type Ponto = [x: number, y: number, z: number];

/**
 * A abertura em forma de "f" no tampo do violino, deitada: começa em um furo redondo,
 * corre pelo meio e termina no outro. As lições seguem esse caminho.
 */
export const CONTORNO: Ponto[] = [
  [-6.2, -1.2, 0.6], [-7.6, -2.5, 0.2], [-8.6, -0.4, -0.4], [-7.2, 2.5, -0.6], [-3.8, 2.2, 0.4],
  [0, 0, 0],
  [3.8, -2.2, -0.4], [7.2, -2.5, 0.6], [8.6, 0.4, 0.4], [7.6, 2.5, -0.2], [6.2, 1.2, -0.6],
];

/** Lugar de cada lição no caminho, de 0 a 1. */
export const lugarNoCaminho = (k: number, total: number) => (total < 2 ? 0 : k / (total - 1));

/** Com a tela em pé, o "f" também fica em pé, com a primeira lição em cima. */
export const orientar = ([x, y, z]: Ponto, emPe: boolean): Ponto => (emPe ? [y, -x, z] : [x, y, z]);

export interface Estrela { topico: Topico; brilho: number; acesa: boolean }

export function criarEstrelas(topicos: Topico[], licoes: Licao[]): Estrela[] {
  return topicos.map((topico) => {
    const l = licoes.find((x) => x.topico === topico);
    return { topico, acesa: l?.acesa ?? false, brilho: l?.acesa ? 1 : Math.min(1, (l?.seguidas ?? 0) / META) };
  });
}

/** A próxima a acender depois da atual; dá a volta. Nula se todas brilham. */
export function proximaApagada(estrelas: Estrela[], depoisDe: Topico | null = null): Topico | null {
  const k = estrelas.findIndex((e) => e.topico === depoisDe) + 1;
  return [...estrelas.slice(k), ...estrelas.slice(0, k)]
    .find((e) => !e.acesa && e.topico !== depoisDe)?.topico ?? null;
}
