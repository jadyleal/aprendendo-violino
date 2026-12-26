/** Onde fica cada música na galáxia. Sem desenho: só contas. */

import type { ResumoPartitura } from "../api";

export interface Planeta {
  id: number;
  raio: number;
  favorita: boolean;
  /** De 0 a 1: quanto já foi treinada. */
  brilho: number;
  /** De 0 a 1 na roda de cores: tons vizinhos no ciclo das quintas têm cores vizinhas. */
  matiz: number;
}

const PRIMEIRA_ORBITA = 5.5;
const ENTRE_ORBITAS = 3.6;
/** Uma hora de treino já dá o brilho todo. */
const TREINO_CHEIO = 3600;

const lugaresNaOrbita = (k: number) => 5 + 4 * k;
export const raioDaOrbita = (k: number) => PRIMEIRA_ORBITA + k * ENTRE_ORBITAS;

/** Órbita e ângulo do item na ordem da lista: os primeiros ficam perto do sol. */
export function lugarNaGalaxia(indice: number, total: number): { orbita: number; angulo: number } {
  let orbita = 0;
  let antes = 0;
  while (indice >= antes + lugaresNaOrbita(orbita)) antes += lugaresNaOrbita(orbita++);
  // A última órbita, incompleta, distribui o que tem.
  const nela = Math.min(lugaresNaOrbita(orbita), total - antes);
  return { orbita, angulo: ((indice - antes) / nela) * 2 * Math.PI + orbita * 0.9 };
}

export const orbitasUsadas = (total: number) => (total ? lugarNaGalaxia(total - 1, total).orbita + 1 : 0);

export function criarPlaneta(p: ResumoPartitura): Planeta {
  const quintas = p.tom ?? p.tonalidade_quintas ?? 0;
  return {
    id: p.id, favorita: p.favorita,
    raio: Math.min(1.25, 0.5 + Math.sqrt(p.compassos) * 0.09),
    brilho: Math.min(1, Math.sqrt(p.segundos_treinados / TREINO_CHEIO)),
    matiz: ((((quintas % 12) + 12) % 12) / 12 + 0.58) % 1,
  };
}
