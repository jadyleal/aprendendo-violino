/** Prêmios da gravação. Só nascem do que o microfone mediu. */

import { type Avaliacao, contar } from "./avaliacao";

export interface Sequencia { atual: number; maior: number }

/** Acertos seguidos. A nota incerta não soma nem quebra: ninguém sabe se saiu certa. */
export function contarSequencia(a: Avaliacao): Sequencia {
  // Pela ordem em que foram tocadas, que um trecho repetido faz diferir da ordem escrita.
  const ordem = [...a.notas.values()].sort((x, y) => x.inicio - y.inicio);
  let [atual, maior] = [0, 0];
  for (const { situacao } of ordem) {
    if (situacao === "incerta") continue;
    atual = situacao === "certa" ? atual + 1 : 0;
    maior = Math.max(maior, atual);
  }
  return { atual, maior };
}

/** Com menos notas que isto, as estrelas não diriam nada. */
export const MINIMO_ESTRELAS = 8;
const CORTES = [0.6, 0.8, 0.95];

/** De 0 a 3; nulo quando o trecho é curto demais. */
export function estrelas(a: Avaliacao): number | null {
  const n = contar(a);
  if (n.julgadas < MINIMO_ESTRELAS) return null;
  return CORTES.filter((c) => n.certa / n.julgadas >= c).length;
}
