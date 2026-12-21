/** Digitação na primeira posição. Outras posições ainda não têm regras validadas. */

import { grau, midi } from "./alturas";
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

const CUSTO_QUARTO_DEDO = 0.6;
const CUSTO_GRAFIA = 0.4;
const CUSTO_TROCA_CORDA = 0.25;
const NOTA_RAPIDA = TICKS_SEMINIMA / 4;

export const nomeCorda = (id: Corda) => CORDAS.find((c) => c.id === id)!.nome;

export function descreverDigitacao(d: Digitacao): string {
  if (d.dedo === 0) return `corda ${nomeCorda(d.corda)} solta`;
  const variante = d.variante === "normal" || !d.variante ? "" : ` ${d.variante}`;
  return `corda ${nomeCorda(d.corda)}, dedo ${d.dedo}${variante}`;
}

export const mesmaDigitacao = (a: Digitacao, b: Digitacao) =>
  a.corda === b.corda && a.dedo === b.dedo && a.posicao === b.posicao && a.variante === b.variante;

export function candidatos(altura: Altura): Digitacao[] {
  return CORDAS.flatMap(({ id, solta }) =>
    (DEDOS[midi(altura) - midi(solta)] ?? []).map(([dedo, variante]) => ({
      corda: id, dedo, posicao: 1, variante,
    })),
  );
}

function custoProprio(d: Digitacao, altura: Altura): number {
  const solta = CORDAS.find((c) => c.id === d.corda)!.solta;
  // Mi♭ na corda Lá está quatro letras acima: pede o dedo 4, não o 3.
  const grafia = grau(altura) - grau(solta) === d.dedo ? 0 : CUSTO_GRAFIA;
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
          ? "Fora da primeira posição."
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
        const troca = depoisDePausa ? 0 : CUSTO_TROCA_CORDA * (rapida ? 2 : 1);
        const passo: Passo = { opcoes, custos: [], anterior: [] };
        for (const d of opcoes) {
          let melhor = 0;
          let custo = previo ? Infinity : 0;
          previo?.opcoes.forEach((p, k) => {
            const total = previo.custos[k]! + troca * Math.abs(indiceCorda(p) - indiceCorda(d));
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
