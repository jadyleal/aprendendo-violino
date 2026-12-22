/** Resumo do histórico, com os dias no fuso do aparelho. */

import type { Sessao } from "../api";

export const diaDe = (d: Date) =>
  d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function duracaoTreino(segundos: number): string {
  if (segundos < 60) return `${Math.round(segundos)} s`;
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `${minutos} min`;
  const resto = minutos % 60;
  return `${Math.floor(minutos / 60)} h${resto ? ` ${resto} min` : ""}`;
}

export function resumir(sessoes: Sessao[], hoje: Date) {
  const porDia = new Map<string, Sessao[]>();
  for (const s of sessoes) {
    const dia = diaDe(new Date(s.inicio));
    porDia.set(dia, [...(porDia.get(dia) ?? []), s]);
  }
  const dias = Array.from({ length: 7 }, (_, k) => {
    // Pelo calendário, e não somando 24 h: funciona também no horário de verão.
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6 + k);
    const dia = diaDe(d);
    return {
      dia, nome: k === 6 ? "Hoje" : d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric" }),
      segundos: (porDia.get(dia) ?? []).reduce((s, x) => s + x.segundos, 0),
    };
  });
  return {
    dias, semana: dias.reduce((s, d) => s + d.segundos, 0),
    diasAtivos: dias.filter((d) => d.segundos > 0).length,
    porDia: [...porDia].map(([dia, lista]) => ({ dia, sessoes: lista })),
  };
}
