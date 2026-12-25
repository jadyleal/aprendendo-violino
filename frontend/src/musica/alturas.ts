import type { Altura, Letra } from "./tipos";

export const LETRAS: Letra[] = ["C", "D", "E", "F", "G", "A", "B"];
const SEMITONS: Record<Letra, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const NOME_LETRA: Record<Letra, string> = {
  C: "Dó", D: "Ré", E: "Mi", F: "Fá", G: "Sol", A: "Lá", B: "Si",
};
const SINAIS: Record<string, string> = { "-2": "♭♭", "-1": "♭", "0": "", "1": "♯", "2": "𝄪" };

/** Extensão da primeira posição: do Sol solto ao quarto dedo na corda Mi. */
export const MIDI_MIN = 55;
export const MIDI_MAX = 83;
/** Até onde se pode escrever: Mi7, o fim do espelho. Acima de MIDI_MAX a mão muda de posição. */
export const MIDI_ESCRITA_MAX = 100;

export const midi = (a: Altura) => (a.oitava + 1) * 12 + SEMITONS[a.letra] + a.alteracao;

export const nomeAltura = (a: Altura) =>
  `${NOME_LETRA[a.letra]}${SINAIS[a.alteracao] ?? ""}${a.oitava}`;

/** Nome de um som ouvido: sem grafia própria, usa sustenido ou bemol conforme a armadura. */
export function nomeDoMidi(m: number, quintas: number): string {
  const oitava = Math.floor(m / 12) - 1;
  const alteracao = LETRAS.some((l) => SEMITONS[l] === m % 12) ? 0 : quintas < 0 ? -1 : 1;
  const letra = LETRAS.find((l) => SEMITONS[l] === (m % 12) - alteracao)!;
  return nomeAltura({ letra, alteracao, oitava });
}

/** Conta letras, não semitons: Ré4 e Ré♯4 têm o mesmo grau. */
export const grau = (a: Altura) => a.oitava * 7 + LETRAS.indexOf(a.letra);

export const frequencia = (m: number, a4 = 440) => a4 * 2 ** ((m - 69) / 12);

const ORDEM_SUSTENIDOS: Letra[] = ["F", "C", "G", "D", "A", "E", "B"];

export function alteracaoDaArmadura(letra: Letra, quintas: number): number {
  const i = ORDEM_SUSTENIDOS.indexOf(letra);
  if (quintas > 0) return i < quintas ? 1 : 0;
  return 6 - i < -quintas ? -1 : 0;
}

/** Sobe ou desce graus da escala, seguindo a armadura. */
export function moverGrau(a: Altura, passos: number, quintas: number): Altura {
  const g = grau(a) + passos;
  const letra = LETRAS[((g % 7) + 7) % 7]!;
  return { letra, oitava: Math.floor(g / 7), alteracao: alteracaoDaArmadura(letra, quintas) };
}

/** Altura com essa letra mais próxima da referência, em toda a extensão do violino. */
export function alturaMaisProxima(letra: Letra, quintas: number, referencia: number): Altura {
  const alteracao = alteracaoDaArmadura(letra, quintas);
  return [3, 4, 5, 6, 7]
    .map((oitava): Altura => ({ letra, alteracao, oitava }))
    .filter((a) => midi(a) >= MIDI_MIN && midi(a) <= MIDI_ESCRITA_MAX)
    .reduce((x, y) =>
      Math.abs(midi(y) - referencia) < Math.abs(midi(x) - referencia) ? y : x);
}
