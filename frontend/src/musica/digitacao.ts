/** Digitação na primeira posição e, só para o que não cabe nela, nas posições altas da corda Mi. */

import { MIDI_ESCRITA_MAX, grau, midi, moverGrau } from "./alturas";
import { TICKS_SEMINIMA } from "./tempo";
import type { Altura, Compasso, Corda, Dedo, Digitacao, Evento, Variante } from "./tipos";

export const CORDAS: { id: Corda; nome: string; solta: Altura }[] = [
  { id: "sol", nome: "Sol", solta: { letra: "G", alteracao: 0, oitava: 3 } },
  { id: "re", nome: "Ré", solta: { letra: "D", alteracao: 0, oitava: 4 } },
  { id: "la", nome: "Lá", solta: { letra: "A", alteracao: 0, oitava: 4 } },
  { id: "mi", nome: "Mi", solta: { letra: "E", alteracao: 0, oitava: 5 } },
];

/** Semitons acima da corda solta → dedos possíveis. */
const DEDOS: Record<number, [Dedo, Variante | null][]> = {
  0: [[0, null]],
  1: [[1, "baixo"]],
  2: [[1, "normal"]],
  3: [[2, "baixo"]],
  4: [[2, "alto"]],
  5: [[3, "normal"]],
  6: [[3, "alto"], [4, "baixo"]],
  7: [[4, "normal"]],
};

export interface LugarDoMolde { semitons: number; dedo: Dedo; variante: Variante | null }
/** Todos os lugares da primeira posição, da corda solta ao dedo 4. */
export const MOLDE: LugarDoMolde[] = Object.entries(DEDOS).flatMap(([semitons, dedos]) =>
  dedos.map(([dedo, variante]) => ({ semitons: Number(semitons), dedo, variante })));

/** A nota de um lugar da primeira posição. A letra acompanha o dedo; o sinal acerta o som. */
export function notaDoMolde(corda: number, l: LugarDoMolde): { altura: Altura; digitacao: Digitacao } {
  const { id, solta } = CORDAS[corda]!;
  const natural = moverGrau(solta, l.dedo, 0);
  return {
    altura: { ...natural, alteracao: midi(solta) + l.semitons - midi(natural) },
    digitacao: { corda: id, dedo: l.dedo, posicao: 1, variante: l.variante },
  };
}

/**
 * Semitons da corda solta até o dedo 1 normal, em cada posição (escala maior da corda).
 * O molde da mão é o mesmo da primeira: DEDOS deslocado.
 */
const DEDO_UM = [2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19];

const CUSTO_QUARTO_DEDO = 0.6;
const CUSTO_GRAFIA = 0.4;
const CUSTO_TROCA_CORDA = 0.25;
/** Cada vez que a mão sai do lugar: melhor uma mudança só que duas seguidas. */
const CUSTO_SAIR = 0.3;
/** Por posição que a mão anda entre duas notas. */
const CUSTO_MUDANCA = 0.5;
/** Por posição acima da primeira: na dúvida, a mais baixa. */
const CUSTO_ALTURA = 0.1;
/** A segunda é menos usual que a terceira: só entra por escolha manual ou se compensar muito. */
const CUSTO_SEGUNDA = 1.5;
const NOTA_RAPIDA = TICKS_SEMINIMA / 4;

export const nomeCorda = (id: Corda) => CORDAS.find((c) => c.id === id)!.nome;

export function descreverDigitacao(d: Digitacao): string {
  if (d.dedo === 0) return `corda ${nomeCorda(d.corda)} solta`;
  const variante = d.variante === "normal" || !d.variante ? "" : ` ${d.variante}`;
  const posicao = d.posicao > 1 ? `, ${d.posicao}ª posição` : "";
  return `corda ${nomeCorda(d.corda)}, dedo ${d.dedo}${variante}${posicao}`;
}

/** Curto, para caber no desenho: "2↑". */
export const textoDaDigitacao = (d: Digitacao) =>
  `${d.dedo}${d.variante === "baixo" ? "↓" : d.variante === "alto" ? "↑" : ""}`;

export const mesmaDigitacao = (a: Digitacao, b: Digitacao) =>
  a.corda === b.corda && a.dedo === b.dedo && a.posicao === b.posicao && a.variante === b.variante;

/** Modos de tocar a nota. Posições altas só aparecem quando a primeira não alcança. */
export function candidatos(altura: Altura): Digitacao[] {
  const primeira = CORDAS.flatMap(({ id, solta }) =>
    (DEDOS[midi(altura) - midi(solta)] ?? []).map(([dedo, variante]) => ({
      corda: id, dedo, posicao: 1, variante,
    })),
  );
  if (primeira.length || midi(altura) > MIDI_ESCRITA_MAX) return primeira;
  const acimaDoMi = midi(altura) - midi(CORDAS[3]!.solta);
  return DEDO_UM.flatMap((base, k) => {
    const noMolde = acimaDoMi - base + DEDO_UM[0]!;
    if (k === 0 || noMolde < 1) return [];
    return (DEDOS[noMolde] ?? []).map(([dedo, variante]): Digitacao => ({
      corda: "mi", dedo, posicao: k + 1, variante,
    }));
  });
}

function custoProprio(d: Digitacao, altura: Altura): number {
  const solta = CORDAS.find((c) => c.id === d.corda)!.solta;
  // Mi♭ na corda Lá está quatro letras acima: pede o dedo 4, não o 3.
  const grafia = grau(altura) - grau(solta) - (d.posicao - 1) === d.dedo ? 0 : CUSTO_GRAFIA;
  if (d.posicao > 1)
    return grafia + CUSTO_ALTURA * d.posicao + (d.posicao === 2 ? CUSTO_SEGUNDA : 0);
  // O 4 normal equivale à próxima corda solta, mais fácil; o 4 baixo não tem alternativa.
  return grafia + (d.dedo === 4 && d.variante === "normal" ? CUSTO_QUARTO_DEDO : 0);
}

const indiceCorda = (d: Digitacao) => CORDAS.findIndex((c) => c.id === d.corda);

export interface NotaDigitada {
  digitacao: Digitacao | null;
  origem: "manual" | "automatica";
  /** Mensagem quando não há solução ou a escolha manual não serve. */
  problema: string | null;
}

interface Passo {
  opcoes: Digitacao[];
  custos: number[];
  anterior: number[];
}

/**
 * Escolhe a sequência de menor custo, respeitando as escolhas manuais.
 * O resultado acompanha compassos e eventos; pausas ficam nulas.
 */
export function digitar(compassos: Compasso[]): (NotaDigitada | null)[][] {
  const saida: (NotaDigitada | null)[][] = compassos.map((c) => c.eventos.map(() => null));
  const passos: Passo[] = [];
  const alvos: NotaDigitada[] = [];
  let anterior: Evento | null = null;
  let ultima: NotaDigitada | null = null;

  compassos.forEach((compasso, c) =>
    compasso.eventos.forEach((e, i) => {
      if (!e.altura) {
        anterior = e;
        return;
      }
      if (anterior?.ligada && ultima) {
        // Prolongamento: a mão não muda.
        saida[c]![i] = ultima;
        anterior = e;
        return;
      }
      const todas = candidatos(e.altura);
      const manual = e.digitacao && todas.find((d) => mesmaDigitacao(d, e.digitacao!));
      const nota: NotaDigitada = {
        digitacao: null,
        origem: manual ? "manual" : "automatica",
        problema: todas.length === 0
          ? "Fora do alcance do violino."
          : e.digitacao && !manual
            ? "A digitação escolhida não produz esta nota; usando a sugestão."
            : null,
      };
      saida[c]![i] = nota;
      ultima = nota;
      const opcoes = manual ? [manual] : todas;
      if (opcoes.length) {
        const previo = passos.at(-1);
        const depoisDePausa = anterior === null || anterior.tipo === "pausa";
        const rapida = Math.min(e.duracao, anterior?.duracao ?? Infinity) <= NOTA_RAPIDA;
        const pressa = depoisDePausa ? 0 : rapida ? 2 : 1;
        const troca = (a: Digitacao, b: Digitacao) => pressa * (
          CUSTO_TROCA_CORDA * Math.abs(indiceCorda(a) - indiceCorda(b))
          + (a.posicao === b.posicao ? 0 : CUSTO_SAIR)
          + CUSTO_MUDANCA * Math.abs(a.posicao - b.posicao));
        const passo: Passo = { opcoes, custos: [], anterior: [] };
        for (const d of opcoes) {
          let melhor = 0;
          let custo = previo ? Infinity : 0;
          previo?.opcoes.forEach((p, k) => {
            const total = previo.custos[k]! + troca(p, d);
            if (total < custo) {
              custo = total;
              melhor = k;
            }
          });
          passo.custos.push(custo + custoProprio(d, e.altura!));
          passo.anterior.push(melhor);
        }
        passos.push(passo);
        alvos.push(nota);
      }
      anterior = e;
    }),
  );

  const fim = passos.at(-1);
  let k = fim ? fim.custos.indexOf(Math.min(...fim.custos)) : 0;
  for (let p = passos.length - 1; p >= 0; p--) {
    alvos[p]!.digitacao = passos[p]!.opcoes[k]!;
    k = passos[p]!.anterior[k]!;
  }
  return saida;
}
