import { ErroMusical, type Compasso, type Evento, type Figura } from "./tipos";

export const TICKS_SEMINIMA = 10080;
const TICKS_SEMIBREVE = 4 * TICKS_SEMINIMA;
/** Menor figura sem quiáltera (semifusa). Quiálteras completas caem nesta grade. */
export const GRADE = TICKS_SEMIBREVE / 64;

export const FIGURAS: Figura[] = [
  "semibreve", "minima", "seminima", "colcheia", "semicolcheia", "fusa", "semifusa",
];

export const NOME_FIGURA: Record<Figura, string> = {
  semibreve: "semibreve", minima: "mínima", seminima: "semínima", colcheia: "colcheia",
  semicolcheia: "semicolcheia", fusa: "fusa", semifusa: "semifusa",
};

export function ticksDaFigura(
  figura: Figura, pontos = 0, [atual, normal]: [number, number] = [1, 1],
): number {
  const base = TICKS_SEMIBREVE / 2 ** FIGURAS.indexOf(figura);
  const ticks = (base * (2 - 1 / 2 ** pontos) * normal) / atual;
  if (!Number.isInteger(ticks)) throw new ErroMusical("Essa duração não é suportada.");
  return ticks;
}

export function nomeDuracao(e: Pick<Evento, "figura" | "pontos" | "quialtera">): string {
  const pontos = e.pontos === 0 ? "" : e.pontos === 1 ? " pontuada" : ` com ${e.pontos} pontos`;
  const grupo = !ehQuialtera(e) ? "" : e.quialtera[0] === 3 ? " de tercina" : " de quiáltera";
  return NOME_FIGURA[e.figura] + pontos + grupo;
}

export const ehQuialtera = (e: Pick<Evento, "quialtera">) => e.quialtera[0] !== e.quialtera[1];

export const duracaoDoCompasso = (tempos: number, unidade: number) =>
  (tempos * TICKS_SEMIBREVE) / unidade;

export const ehComposto = (tempos: number, unidade: number) =>
  unidade >= 8 && tempos >= 6 && tempos % 3 === 0;

/** Unidade de pulso: semínima pontuada em 6/8, semínima em 4/4, colcheia em 3/8. */
export const pulsoDoCompasso = (tempos: number, unidade: number) =>
  (TICKS_SEMIBREVE / unidade) * (ehComposto(tempos, unidade) ? 3 : 1);

export function criarPausa(inicio: number, figura: Figura, pontos = 0): Evento {
  return {
    inicio, duracao: ticksDaFigura(figura, pontos), tipo: "pausa", altura: null,
    figura, pontos, quialtera: [1, 1], ligada: false, digitacao: null,
  };
}

/** Pausas que preenchem [inicio, fim), alinhadas às subdivisões do compasso. */
export function preencherComPausas(
  inicio: number, fim: number, compasso: Pick<Compasso, "tempos" | "unidade" | "duracao">,
): Evento[] {
  if (inicio === 0 && fim === compasso.duracao) {
    for (const pontos of [0, 1])
      for (const figura of FIGURAS)
        if (ticksDaFigura(figura, pontos) === fim) return [criarPausa(0, figura, pontos)];
  }
  const pausas: Evento[] = [];
  const composto = ehComposto(compasso.tempos, compasso.unidade);
  const pulso = pulsoDoCompasso(compasso.tempos, compasso.unidade);
  const figuraDoPulso = FIGURAS.find((f) => ticksDaFigura(f, 1) === pulso);
  let t = inicio;
  while (t < fim) {
    let pausa: Evento | undefined;
    if (composto && figuraDoPulso && t % pulso === 0 && fim - t >= pulso) {
      pausa = criarPausa(t, figuraDoPulso, 1);
    } else {
      const figura = FIGURAS.find((f) => {
        const ticks = ticksDaFigura(f);
        return ticks <= fim - t && t % ticks === 0;
      });
      if (figura) pausa = criarPausa(t, figura);
    }
    if (!pausa) throw new ErroMusical("Não foi possível completar o compasso com pausas.");
    pausas.push(pausa);
    t += pausa.duracao;
  }
  return pausas;
}

/** Separa os eventos em grupos: cada quiáltera inteira, ou um evento comum sozinho. */
export function agrupar(eventos: Evento[]): Evento[][] {
  const grupos: Evento[][] = [];
  let aberto: Evento[] = [];
  let soma = 0;
  for (const e of eventos) {
    if (!ehQuialtera(e)) {
      if (aberto.length) grupos.push(aberto);
      aberto = [];
      soma = 0;
      grupos.push([e]);
      continue;
    }
    aberto.push(e);
    soma += e.duracao;
    if (soma % GRADE === 0) {
      grupos.push(aberto);
      aberto = [];
      soma = 0;
    }
  }
  if (aberto.length) grupos.push(aberto);
  return grupos;
}
