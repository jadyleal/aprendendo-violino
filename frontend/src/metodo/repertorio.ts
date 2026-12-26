/**
 * Músicas que já vêm escritas na trilha do método: melodias tradicionais e obras em domínio público,
 * mais exercícios próprios do aplicativo. O que é de Suzuki não está aqui: a pessoa traz do livro dela.
 */

import { criarConteudo } from "../musica/edicao";
import { FIGURAS, duracaoDoCompasso, ticksDaFigura } from "../musica/tempo";
import type { Altura, Compasso, Conteudo, Corda, Evento, Letra } from "../musica/tipos";

export interface Musica {
  titulo: string;
  compositor: string | null;
  tempos: number;
  unidade: number;
  /** Armadura; todas as peças daqui são maiores. */
  quintas: number;
  bpm: number;
  /**
   * Notas separadas por espaço e compassos por "|". "A4" é uma semínima; "A4:2" dura duas;
   * "A4:t" é colcheia de tercina; "r" é pausa. Os acidentes são sempre escritos. "A4/4" pede o
   * quarto dedo na corda de baixo, em vez da corda solta.
   */
  notas: string;
}

/** Nota da corda solta, que o quarto dedo também dá na corda vizinha. */
const NO_QUARTO_DEDO: Record<string, Corda> = { D4: "sol", A4: "re", E5: "la" };

function lerNota(texto: string, inicio: number): Evento {
  const partes = /^(?:([A-G])(#|b|)(\d)|r)(?::(t|[\d.]+))?(\/4)?$/.exec(texto);
  if (!partes) throw new Error(`Nota mal escrita: "${texto}"`);
  const [, letra, sinal, oitava, valor = "1", quarto] = partes;
  const corda = quarto && NO_QUARTO_DEDO[`${letra}${sinal}${oitava}`];
  if (quarto && !corda) throw new Error(`Quarto dedo fora do lugar: "${texto}"`);
  const tercina = valor === "t";
  const altura: Altura | null = letra
    ? { letra: letra as Letra, alteracao: sinal === "#" ? 1 : sinal === "b" ? -1 : 0, oitava: Number(oitava) } : null;
  const quialtera: [number, number] = tercina ? [3, 2] : [1, 1];
  const ticks = tercina ? ticksDaFigura("colcheia", 0, quialtera) : Number(valor) * ticksDaFigura("seminima");
  for (const pontos of [0, 1])
    for (const figura of FIGURAS)
      if (ticksDaFigura(figura, pontos, quialtera) === ticks)
        return {
          inicio, duracao: ticks, tipo: altura ? "nota" : "pausa", altura, figura, pontos, quialtera,
          ligada: false, digitacao: corda ? { corda, dedo: 4, posicao: 1, variante: "normal" } : null,
        };
  throw new Error(`Duração sem figura: "${texto}"`);
}

export function escrever(m: Musica): Conteudo {
  const textos = m.notas.split("|");
  const cheio = duracaoDoCompasso(m.tempos, m.unidade);
  const base = criarConteudo({ ...m, modo: "maior", quantidade: textos.length });
  return {
    ...base,
    compassos: base.compassos.map((c, k): Compasso => {
      const eventos: Evento[] = [];
      let duracao = 0;
      for (const nota of textos[k]!.trim().split(/\s+/)) {
        const e = lerNota(nota, duracao);
        eventos.push(e);
        duracao += e.duracao;
      }
      // Só a anacruse e o compasso final, que a completa, podem ser menores.
      const naPonta = k === 0 || k === textos.length - 1;
      if (duracao > cheio || (duracao < cheio && !naPonta))
        throw new Error(`${m.titulo}: o compasso ${k + 1} não fecha.`);
      return { ...c, duracao, eventos };
    }),
  };
}

const LA = { compositor: null, tempos: 4, unidade: 4, quintas: 3 };
const SOL = { tempos: 3, unidade: 4, quintas: 1 };

const BRILHA = "A4 A4 E5 E5 | F#5 F#5 E5:2 | D5 D5 C#5 C#5 | B4 B4 A4:2";
const BRILHA_INTEIRA = `${BRILHA} | E5 E5 D5 D5 | C#5 C#5 B4:2 | E5 E5 D5 D5 | C#5 C#5 B4:2 | ${BRILHA}`;
/** Troca cada tempo por duas colcheias da mesma nota. */
const dobrar = (notas: string) => notas.replace(/([A-G]#?\d)(:2)?/g, (_, n: string, dois?: string) =>
  Array(dois ? 4 : 2).fill(`${n}:.5`).join(" "));
const RHODY = "C#5 C#5:.5 B4:.5 A4 A4 | B4 B4 C#5:.5 B4:.5 A4 | E5 E5:.5 D5:.5 C#5 C#5 | B4:.5 A4:.5 B4:.5 C#5:.5 A4:2";
const MAIO = "A4:1.5 C#5:.5 E5 A5 | F#5 A5:.5 F#5:.5 E5:2 | D5:1.5 E5:.5 C#5 A4 | B4:2 A4:2";
const TEMPOS_ATRAS = "A4 A4:.5 B4:.5 C#5 C#5:.5 D5:.5 | E5 F#5:.5 E5:.5 C#5:2 | E5 D5:.5 C#5:.5 B4 C#5:.5 B4:.5 | A4:2 r:2";
const MINUETO_2 = "G4:.5 B4:.5 D5:.5 G5:.5 A4:.5 F#5:.5 | G5 G4 G4 | G4:.5 B4:.5 D5:.5 G5:.5 A4:.5 F#5:.5 | G5 G4 G4";
const MINUETO_2_FIM = "E5 D5:.5 C5:.5 B4:.5 A4:.5 | D5 C5:.5 B4:.5 A4:.5 G4:.5 | A4:t B4:t C5:t D4 F#4 | G4:3";
const MINUETO_3 = "D5 G4:.5 A4:.5 B4:.5 C5:.5 | D5 G4 G4 | E5 C5:.5 D5:.5 E5:.5 F#5:.5 | G5 G4 G4 | C5 D5:.5 C5:.5 B4:.5 A4:.5 | B4 C5:.5 B4:.5 A4:.5 G4:.5";
const LAVRADOR = "G4:1.5 B4:.5 D5:1.5 G4:.5 | C5:.5 E5:.5 G5:.5 E5:.5 D5:1.5 B4:.5";
const LAVRADOR_1 = `${LAVRADOR} | C5:.5 A4:.5 D4:.5 C5:.5 B4:.5 G4:.5 D4:.5 B4:.5 | F#4 E4 D4 r:.5 D4:.5`;
const LAVRADOR_2 = `C5:1.5 B4:.5 A4:1.5 D4:.5 | C5:.5 B4:.5 A4:.5 G4:.5 A4:1.5 D4:.5 | ${LAVRADOR} | C5:.5 A4:.5 D4:.5 C5:.5 B4:.5 G4:.5 D4:.5 B4:.5 | A4 F#4 G4 r:.5`;
const JUDAS = "D5:2 B4:1.5 C5:.5 | D5:2 G4:2 | A4:.5 B4:.5 C5:.5 D5:.5 C5 B4 | A4:3 r | B4:.5 C5:.5 D5:.5 E5:.5 D5 D5 | G5:2 D5:2 | C5 B4 A4:1.5 G4:.5 | G4:3 r";

export const REPERTORIO = {
  // --- Exercícios do aplicativo ---
  "cordas-soltas": {
    titulo: "Cordas soltas: Lá e Mi", ...LA, bpm: 60,
    notas: "A4 A4 A4:2 | E5 E5 E5:2 | A4 r A4 r | E5 r E5 r | A4 A4 r:2 | E5 E5 r:2 | A4 r E5 r | A4:4",
  },
  "ritmo-em-la": {
    titulo: "Ritmos curtos na corda Lá", ...LA, bpm: 60,
    notas: "A4:.5 A4:.5 A4 A4:.5 A4:.5 A4 | A4:.5 A4:.5 A4:.5 A4:.5 A4 A4 | A4 r A4 r | E5:.5 E5:.5 E5 E5:.5 E5:.5 E5"
      + " | E5:.5 E5:.5 E5:.5 E5:.5 E5 E5 | E5 r E5 r | A4:.5 A4:.5 A4 E5:.5 E5:.5 E5 | A4:4",
  },
  "tres-dedos": {
    titulo: "Três dedos na corda Lá", ...LA, bpm: 60,
    notas: "A4 B4 A4:2 | A4 B4 C#5:2 | C#5 B4 A4:2 | A4 B4 C#5 D5 | D5:2 r:2 | D5 C#5 B4 A4 | A4 C#5 B4 D5 | A4:4",
  },
  "tres-dedos-mi": {
    titulo: "Três dedos na corda Mi", ...LA, bpm: 60,
    notas: "E5 F#5 E5:2 | E5 F#5 G#5:2 | G#5 F#5 E5:2 | E5 F#5 G#5 A5 | A5:2 r:2 | A5 G#5 F#5 E5 | E5 G#5 F#5 A5 | E5:4",
  },
  "escala-la": {
    titulo: "Escala de Lá maior, uma oitava", ...LA, bpm: 60,
    notas: "A4 B4 C#5 D5 | E5 F#5 G#5 A5 | A5 G#5 F#5 E5 | D5 C#5 B4 A4",
  },
  "quarto-dedo": {
    titulo: "Quarto dedo e corda solta", compositor: null, tempos: 4, unidade: 4, quintas: 2, bpm: 60,
    notas: "D4 E4 F#4 G4 | A4:2/4 A4:2 | A4/4 G4 F#4 E4 | D4:2 r:2 | A4 B4 C#5 D5 | E5:2/4 E5:2 | E5/4 D5 C#5 B4 | A4:4",
  },
  "escala-re": {
    titulo: "Escala de Ré maior, uma oitava", compositor: null, tempos: 4, unidade: 4, quintas: 2, bpm: 60,
    notas: "D4 E4 F#4 G4 | A4 B4 C#5 D5 | D5 C#5 B4 A4 | G4 F#4 E4 D4",
  },
  "escala-sol": {
    titulo: "Escala de Sol maior, duas oitavas", compositor: null, tempos: 4, unidade: 4, quintas: 1, bpm: 60,
    notas: "G3 A3 B3 C4 | D4 E4 F#4 G4 | A4 B4 C5 D5 | E5 F#5 G5:2 | G5 F#5 E5 D5 | C5 B4 A4 G4 | F#4 E4 D4 C4 | B3 A3 G3:2",
  },
  "brilha-dobrada": { titulo: "Brilha, brilha, em notas dobradas", ...LA, bpm: 60, notas: dobrar(BRILHA_INTEIRA) },
  // --- Melodias ---
  brilha: {
    titulo: "Brilha, brilha, estrelinha", ...LA, compositor: "Tradicional", bpm: 80,
    notas: BRILHA_INTEIRA,
  },
  "lightly-row": {
    titulo: "Lightly Row", ...LA, compositor: "Tradicional", bpm: 90,
    notas: "E5 C#5 C#5:2 | D5 B4 B4:2 | A4 B4 C#5 D5 | E5 E5 E5:2 | E5 C#5 C#5 C#5 | D5 B4 B4 B4 | A4 C#5 E5 E5 | C#5 C#5 C#5:2"
      + " | B4 B4 B4 B4 | B4 C#5 D5:2 | C#5 C#5 C#5 C#5 | C#5 D5 E5:2 | E5 C#5 C#5 C#5 | D5 B4 B4 B4 | A4 C#5 E5 E5 | C#5 C#5 C#5:2",
  },
  vento: {
    titulo: "Song of the Wind", ...LA, compositor: "Tradicional", tempos: 2, bpm: 72,
    notas: "A4:.5 B4:.5 C#5:.5 D5:.5 | E5:.5 E5:.5 E5:.5 E5:.5 | F#5:.5 D5:.5 A5:.5 F#5:.5 | E5 r | F#5:.5 D5:.5 A5:.5 F#5:.5 | E5 r"
      + " | E5:.5 D5:.5 D5:.5 D5:.5 | D5:.5 C#5:.5 C#5:.5 C#5:.5 | C#5:.5 B4:.5 B4:.5 B4:.5 | A4:.5 C#5:.5 E5"
      + " | E5:.5 D5:.5 D5:.5 D5:.5 | D5:.5 C#5:.5 C#5:.5 C#5:.5 | C#5:.5 B4:.5 B4:.5 B4:.5 | A4 r",
  },
  rhody: {
    titulo: "Go Tell Aunt Rhody", ...LA, compositor: "Tradicional", bpm: 84,
    notas: `${RHODY} | C#5 C#5:.5 D5:.5 E5 E5 | F#5 F#5 E5:.5 D5:.5 C#5 | C#5 C#5:.5 D5:.5 E5 E5 | F#5 F#5 E5:2 | ${RHODY}`,
  },
  criancinhas: {
    titulo: "O Come, Little Children", ...LA, compositor: "J. A. P. Schulz", tempos: 2, bpm: 76,
    notas: "E5:.5 | E5 C#5:.5 E5:.5 | E5 C#5:.5 E5:.5 | D5 B4:.5 B4:.5 | C#5 r:.5 E5:.5 | E5 C#5:.5 E5:.5 | E5 C#5:.5 E5:.5 | D5 B4:.5 B4:.5"
      + " | C#5 r:.5 C#5:.5 | B4 B4:.5 B4:.5 | D5 D5:.5 D5:.5 | C#5 C#5:.5 C#5:.5 | F#5 r:.5 F#5:.5 | E5 E5:.5 E5:.5 | A5 E5:.5 C#5:.5 | D5 B4:.5 B4:.5 | A4:1.5",
  },
  maio: {
    titulo: "May Song", ...LA, compositor: "Tradicional", bpm: 92,
    notas: `${MAIO} | E5 E5 D5 D5 | C#5 E5:.5 C#5:.5 B4:2 | E5 E5 D5 D5 | C#5 E5:.5 C#5:.5 B4:2 | ${MAIO}`,
  },
  "long-ago": {
    titulo: "Long, Long Ago", ...LA, compositor: "T. H. Bayly", bpm: 84,
    notas: `A4 A4:.5 B4:.5 C#5 C#5:.5 D5:.5 | E5 F#5:.5 E5:.5 C#5:2 | E5 D5:.5 C#5:.5 B4:2 | D5 C#5:.5 B4:.5 A4:2 | ${TEMPOS_ATRAS}`
      + " | E5 D5:.5 C#5:.5 B4 E4:.5 E4:.5 | D5 C#5:.5 B4:.5 A4:2 | E5 D5:.5 C#5:.5 B4 E4:.5 E4:.5 | D5 C#5:.5 B4:.5 A4:2"
      + ` | ${TEMPOS_ATRAS}`,
  },
  "minueto-1": {
    titulo: "Minueto 1", compositor: "J. S. Bach", ...SOL, bpm: 96,
    notas: "D5 D5 D5 | B4 A4:.5 B4:.5 G4 | A4 D5 C5 | B4:2 A4 | D5 C5:.5 B4:.5 A4:.5 G4:.5 | E5 C5:.5 B4:.5 A4:.5 G4:.5 | F#4 E4:.5 D4:.5 F#4 | G4:3"
      + " | B4 E5:2 | C#5 B4:.5 C#5:.5 A4 | D5 E5 F#5 | E5:.5 D5:.5 C#5:.5 B4:.5 A4 | A5 G5:.5 F#5:.5 E5:.5 D5:.5 | B5 G5:.5 F#5:.5 E5:.5 D5:.5 | C#5 A4 C#5 | D5:3"
      + " | D5 C5:.5 B4:.5 A4 | B4 A4:.5 B4:.5 G4 | C5:2 C5:.5 B4:.5 | A4:3 | D5 C5:.5 B4:.5 A4:.5 G4:.5 | E5 C5:.5 B4:.5 A4:.5 G4:.5 | F#4 E4:.5 D4:.5 F#4 | G4:3",
  },
  "minueto-2": {
    titulo: "Minueto 2", compositor: "J. S. Bach", ...SOL, bpm: 92,
    notas: `${MINUETO_2} | E5 E5 E5:.5 G5:.5 | D5 D5 D5:.5 G5:.5 | C5 D5:.5 C5:.5 B4:.5 C5:.5 | A4:3 | ${MINUETO_2} | ${MINUETO_2_FIM}`
      + " | G4:.5 A4:.5 B4:.5 A4:.5 G4:.5 F#4:.5 | G4 E4 E4 | G5:.5 F#5:.5 E5:.5 G5:.5 F#5:.5 E5:.5 | F#5 B4 B4"
      + " | G5:.5 F#5:.5 E5:.5 G5:.5 F#5:.5 E5:.5 | F#5 B4 E5 | F#5:t G5:t A5:t B4 D#5 | E5 D#5:.5 E5:.5 F#5"
      + " | G5 G5:.5 F#5:.5 E5:.5 D5:.5 | E5 E5:.5 D5:.5 C5:.5 B4:.5 | C5 C5:.5 B4:.5 A4:.5 G4:.5 | F#4 E4:.5 F#4:.5 D4"
      + ` | A4 D4 D4 | B4 D4 D4 | C5 D5:.5 C5:.5 B4:.5 C5:.5 | A4:3 | ${MINUETO_2} | ${MINUETO_2_FIM}`,
  },
  "minueto-3": {
    // Hoje atribuído a Christian Petzold; o livro ainda traz Bach.
    titulo: "Minueto 3", compositor: "C. Petzold (atribuído a J. S. Bach)", ...SOL, bpm: 100,
    notas: `${MINUETO_3} | F#4 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3 | ${MINUETO_3} | A4 B4:.5 A4:.5 G4:.5 F#4:.5 | G4:3`
      + " | B5 G5:.5 A5:.5 B5:.5 G5:.5 | A5 D5:.5 E5:.5 F#5:.5 D5:.5 | G5 E5:.5 F#5:.5 G5:.5 D5:.5 | C#5 B4:.5 C#5:.5 A4"
      + " | A4:.5 B4:.5 C#5:.5 D5:.5 E5:.5 F#5:.5 | G5 F#5 E5 | F#5 A4 C#5 | D5:3 | D5 G4:.5 F#4:.5 G4 | E5 G4:.5 F#4:.5 G4 | D5 C5 B4"
      + " | A4:.5 G4:.5 F#4:.5 G4:.5 A4 | D4:.5 E4:.5 F#4:.5 G4:.5 A4:.5 B4:.5 | C5 B4 A4 | B4:.5 D5:.5 G4 F#4 | G4:3",
  },
  lavrador: {
    titulo: "O Lavrador Alegre", compositor: "R. Schumann", tempos: 4, unidade: 4, quintas: 1, bpm: 92,
    notas: `D4:.5 | ${LAVRADOR_1} | ${LAVRADOR_1} | ${LAVRADOR_2} D4:.5 | ${LAVRADOR_2}`,
  },
  judas: {
    titulo: "Coro de “Judas Macabeu”", compositor: "G. F. Händel", tempos: 4, unidade: 4, quintas: 1, bpm: 92,
    notas: `${JUDAS} | B4:.5 A4:.5 B4:.5 C5:.5 B4 B4 | A4:2 G4:2 | C5 B4 A4 G4 | F#4:3 r | E5:.5 D#5:.5 E5:.5 F#5:.5 E5 F#5 | G5:2 E5:2`
      + ` | F#5 E5:.5 D5:.5 C#5:1.5 D5:.5 | D5:3 r | ${JUDAS}`,
  },
} satisfies Record<string, Musica>;

export type IdMusica = keyof typeof REPERTORIO;
export const musicaDe = (id: IdMusica): Conteudo => escrever(REPERTORIO[id]);
