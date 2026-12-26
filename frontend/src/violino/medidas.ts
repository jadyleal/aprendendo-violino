/**
 * Violino inteiro (4/4) em milímetros. Sem desenho: só contas.
 * x: Sol à esquerda, Mi à direita; y: 0 na pestana, negativo em direção ao cavalete; z: para fora do tampo.
 */

import { midi } from "../musica/alturas";
import { CORDAS, textoDaDigitacao } from "../musica/digitacao";
import type { Altura, Corda, Digitacao } from "../musica/tipos";

/** Da pestana ao cavalete. Varia uns 2 mm de um violino para outro. */
export const CORDA_MM = 328;
export const ESPELHO_MM = 270;
const RAIO_ESPELHO = 42;

/** Onde o dedo encosta: cada semitom encurta a corda na mesma proporção. */
export const distanciaDaPestana = (semitons: number) => CORDA_MM * (1 - 2 ** (-semitons / 12));

/** Um lugar no braço. */
export interface Lugar { corda: number; semitons: number; texto: string }

export function lugarDaNota(altura: Altura, d: Digitacao): Lugar {
  const corda = CORDAS.findIndex((c) => c.id === d.corda);
  return { corda, semitons: midi(altura) - midi(CORDAS[corda]!.solta), texto: textoDaDigitacao(d) };
}

/** De 0 (Sol) a 3 (Mi). As cordas se afastam em direção ao cavalete. */
export function xDaCorda(corda: number, y: number): number {
  const entre = 5.5 + (11.2 - 5.5) * (-y / CORDA_MM);
  return (corda - 1.5) * entre;
}

/** O espelho é abaulado: cai para os lados. */
export const abaulado = (x: number) => (x * x) / (2 * RAIO_ESPELHO);
export const zDoEspelho = (y: number) => 9.2 + 41.2 * (-y / ESPELHO_MM);
export const zDaCorda = (corda: number, y: number) =>
  10.6 + 53.4 * (-y / CORDA_MM) - abaulado(xDaCorda(corda, y));
export const meiaLarguraDoEspelho = (y: number) => 12 + 9 * (-y / ESPELHO_MM);

const formatar = (mm: number) => (mm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Para medir com régua em um violino inteiro. */
export function descreverLugar(corda: Corda, semitons: number): string {
  const nome = CORDAS.find((c) => c.id === corda)!.nome;
  return semitons === 0 ? `Corda ${nome} solta: nenhum dedo.`
    : `Cerca de ${formatar(distanciaDaPestana(semitons))} cm da pestana, em um violino inteiro (4/4).`;
}
