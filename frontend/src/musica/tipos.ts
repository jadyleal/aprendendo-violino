/** Formato trocado com o servidor. Tempo em ticks inteiros: 10080 por semínima. */

export type Letra = "C" | "D" | "E" | "F" | "G" | "A" | "B";
export type Corda = "sol" | "re" | "la" | "mi";
export type Dedo = 0 | 1 | 2 | 3 | 4;
export type Variante = "baixo" | "normal" | "alto";
export type Modo = "maior" | "menor";
export type Figura =
  | "semibreve" | "minima" | "seminima" | "colcheia" | "semicolcheia" | "fusa" | "semifusa";

export interface Altura {
  letra: Letra;
  /** Semitons: -1 bemol, 1 sustenido. */
  alteracao: number;
  oitava: number;
}

export interface Digitacao {
  corda: Corda;
  dedo: Dedo;
  posicao: number;
  /** Nula na corda solta. */
  variante: Variante | null;
}

export interface Evento {
  /** Relativo ao início do compasso. */
  inicio: number;
  duracao: number;
  tipo: "nota" | "pausa";
  altura: Altura | null;
  figura: Figura;
  pontos: number;
  /** [3, 2] = três no tempo de duas; [1, 1] = sem quiáltera. */
  quialtera: [number, number];
  /** Prolonga até a próxima nota, que deve ter a mesma altura. */
  ligada: boolean;
  /** Só escolhas manuais; a sugestão automática é recalculada. */
  digitacao: Digitacao | null;
}

export interface Compasso {
  tempos: number;
  unidade: number;
  quintas: number;
  modo: Modo;
  duracao: number;
  eventos: Evento[];
  /** Setor da foto, só durante a conferência de uma importação. Não é gravado. */
  setor?: number;
}

export interface Andamento {
  /** Absoluto, desde o início da partitura. */
  tick: number;
  bpm: number;
  /** Duração da unidade de pulso. */
  pulso: number;
}

export interface Conteudo {
  titulo: string;
  compositor: string | null;
  andamentos: Andamento[];
  compassos: Compasso[];
}

export interface Partitura extends Conteudo {
  id: number;
  revisao: number;
  origem: "exemplo" | "criada" | "importada";
  /** Importação que guarda os arquivos originais. */
  importacao: number | null;
  /** Tom escolhido para tocar, em quintas; nulo é o original, em que o conteúdo sempre está. */
  tom: number | null;
}

/** Erro com mensagem pronta para mostrar na tela. */
export class ErroMusical extends Error {}
