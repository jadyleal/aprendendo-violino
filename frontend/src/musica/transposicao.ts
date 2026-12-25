/** Leva a música para outro tom. Nunca altera a partitura recebida. */

import { LETRAS, MIDI_ESCRITA_MAX, MIDI_MAX, MIDI_MIN, alteracaoDaArmadura, grau, midi } from "./alturas";
import type { Altura, Conteudo, Modo } from "./tipos";

/** Os doze tons, de Dó a Si, na grafia mais simples. */
const TONS: Record<Modo, number[]> = {
  maior: [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5],
  menor: [-3, 4, -1, -6, 1, -4, 3, -2, 5, 0, -5, 2],
};

const modulo = (n: number, m: number) => ((n % m) + m) % m;
const alturas = (c: Conteudo) =>
  c.compassos.flatMap((m) => m.eventos.flatMap((e) => (e.altura ? [midi(e.altura)] : [])));

/**
 * Semitons até o novo tom, na oitava em que tudo se toca, com mais notas na primeira
 * posição e, no empate, a mais próxima.
 */
function escolherSemitons(sons: number[], diferenca: number): { semitons: number; fora: number } {
  const base = modulo(7 * diferenca, 12);
  const contar = (semitons: number, maximo: number) =>
    sons.filter((s) => s + semitons < MIDI_MIN || s + semitons > maximo).length;
  return [base, base - 12, base + 12, base - 24]
    .map((semitons) => ({
      semitons, fora: contar(semitons, MIDI_MAX), impossiveis: contar(semitons, MIDI_ESCRITA_MAX),
    }))
    .reduce((a, b) => b.impossiveis < a.impossiveis || (b.impossiveis === a.impossiveis
      && b.fora < a.fora)
      || (b.impossiveis === a.impossiveis && b.fora === a.fora && Math.abs(b.semitons) < Math.abs(a.semitons)) ? b : a);
}

function moverAltura(a: Altura, graus: number, semitons: number): Altura {
  const alvo = midi(a) + semitons;
  const escrever = (g: number): Altura => {
    const letra = LETRAS[modulo(g, 7)]!;
    const natural = { letra, alteracao: 0, oitava: Math.floor(g / 7) };
    return { ...natural, alteracao: alvo - midi(natural) };
  };
  const g = grau(a) + graus;
  const nova = escrever(g);
  if (Math.abs(nova.alteracao) <= 2) return nova;
  // Acidente triplo não existe na prática: usa a nota vizinha de mesmo som.
  return [g - 1, g + 1, g - 2, g + 2].map(escrever)
    .reduce((x, y) => (Math.abs(y.alteracao) < Math.abs(x.alteracao) ? y : x));
}

/** A música no tom pedido (em quintas); nulo devolve a original. */
export function transpor<T extends Conteudo>(conteudo: T, quintas: number | null): T {
  const diferenca = quintas === null ? 0 : quintas - conteudo.compassos[0]!.quintas;
  if (diferenca === 0) return conteudo;
  const { semitons } = escolherSemitons(alturas(conteudo), diferenca);
  return {
    ...conteudo,
    compassos: conteudo.compassos.map((m) => {
      // Mudanças de armadura no meio da música acompanham; além de 7 sinais, troca a grafia.
      let nova = m.quintas + diferenca;
      if (nova > 7) nova -= 12;
      if (nova < -7) nova += 12;
      const resto = modulo(4 * (nova - m.quintas), 7);
      const graus = resto + 7 * Math.round(((semitons * 7) / 12 - resto) / 7);
      return {
        ...m, quintas: nova,
        eventos: m.eventos.map((e) => (e.altura
          // A digitação manual valia para a nota antiga.
          ? { ...e, altura: moverAltura(e.altura, graus, semitons), digitacao: null } : e)),
      };
    }),
  };
}

export interface OpcaoDeTom {
  quintas: number;
  /** Notas que ficam fora da primeira posição. */
  fora: number;
}

export function opcoesDeTom(conteudo: Conteudo): OpcaoDeTom[] {
  const { quintas: original, modo } = conteudo.compassos[0]!;
  const sons = alturas(conteudo);
  return TONS[modo].filter((q) => modulo(q - original, 12) !== 0)
    .map((quintas) => ({ quintas, fora: escolherSemitons(sons, quintas - original).fora }));
}

// Peso de cada grau cromático em uma tonalidade (Krumhansl e Kessler, 1982).
const PERFIL: Record<Modo, number[]> = {
  maior: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  menor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};
const MINIMO_FORA_DO_TOM = 0.1;
/** Diferença de encaixe na escala que ainda pode ser só acidente de passagem. */
const FOLGA_DE_ESCALA = 0.05;

function correlacao(x: number[], y: number[]): number {
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const [mx, my] = [media(x), media(y)];
  let [xy, xx, yy] = [0, 0, 0];
  x.forEach((v, k) => {
    xy += (v - mx) * (y[k]! - my);
    xx += (v - mx) ** 2;
    yy += (y[k]! - my) ** 2;
  });
  return xy / Math.sqrt(xx * yy);
}

/**
 * Tonalidade que combina melhor com as notas, só quando a armadura escrita
 * claramente não combina. É uma estimativa: quem decide é o usuário.
 */
export function sugerirTonalidade(conteudo: Conteudo): { quintas: number; modo: Modo } | null {
  const pesos = new Array<number>(12).fill(0);
  for (const m of conteudo.compassos)
    for (const e of m.eventos) if (e.altura) pesos[midi(e.altura) % 12]! += e.duracao;
  const total = pesos.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const foraDaEscala = (quintas: number) => {
    const escala = new Set(LETRAS.map((letra) =>
      modulo(midi({ letra, oitava: 4, alteracao: alteracaoDaArmadura(letra, quintas) }), 12)));
    return pesos.reduce((s, p, k) => s + (escala.has(k) ? 0 : p), 0) / total;
  };
  const atual = conteudo.compassos[0]!;
  const fora = foraDaEscala(atual.quintas);
  if (fora < MINIMO_FORA_DO_TOM) return null;
  // Primeiro a escala tem de comportar as notas; o perfil só decide entre as que comportam.
  // Sem isso, uma nota muito repetida seria tomada por tônica.
  const candidatas = (["maior", "menor"] as Modo[]).flatMap((modo) => TONS[modo].map((quintas, tonica) => ({
    quintas, modo, fora: foraDaEscala(quintas),
    nota: correlacao(pesos.map((_, k) => pesos[(k + tonica) % 12]!), PERFIL[modo]),
  })));
  const minimo = Math.min(...candidatas.map((c) => c.fora));
  const melhor = candidatas.filter((c) => c.fora <= minimo + FOLGA_DE_ESCALA)
    .reduce((a, b) => (b.nota > a.nota ? b : a));
  if (modulo(melhor.quintas - atual.quintas, 12) === 0 || melhor.fora > fora / 2) return null;
  return { quintas: melhor.quintas, modo: melhor.modo };
}
