/** Preferências de treino. Ficam em cada aparelho: volume e tela variam entre eles. */

import { useCallback, useEffect, useState } from "react";

const CHAVE = "violino.treino";

const PADRAO = {
  modo: "continuo" as "continuo" | "passo",
  velocidade: 100,
  contagem: true,
  metronomo: true,
  volumeMetronomo: 60,
  subdivisoes: false,
  referencia: true,
  volumeReferencia: 60,
  a4: 440,
  mostrarPartitura: true,
  pista: "3d" as "3d" | "plana",
  orientacao: "automatica" as "automatica" | "horizontal" | "vertical",
  elementosGrandes: false,
  reduzirEfeitos: false,
  pendulo: true,
  /** Violino com o dedo aceso, ao lado da pista. */
  violino: true,
  /** Com fones, a melodia pode tocar durante a gravação sem entrar no microfone. */
  fones: false,
};
export type Preferencias = typeof PADRAO;

const LIMITES: Partial<Record<keyof Preferencias, [number, number]>> = {
  velocidade: [25, 150], volumeMetronomo: [0, 100], volumeReferencia: [0, 100], a4: [430, 450],
};
const OPCOES: Partial<Record<keyof Preferencias, string[]>> = {
  modo: ["continuo", "passo"], pista: ["3d", "plana"], orientacao: ["automatica", "horizontal", "vertical"],
};

/** Aproveita só o que for válido; o resto volta ao padrão. */
export function lerPreferencias(texto: string | null): Preferencias {
  const p: Record<string, unknown> = {
    ...PADRAO,
    reduzirEfeitos: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  };
  let salvo: unknown = null;
  try {
    salvo = JSON.parse(texto ?? "null");
  } catch {
    // Texto corrompido: fica o padrão.
  }
  if (salvo && typeof salvo === "object")
    for (const [k, v] of Object.entries(salvo)) {
      const chave = k as keyof Preferencias;
      if (!(k in PADRAO) || typeof v !== typeof PADRAO[chave]) continue;
      const limites = LIMITES[chave];
      if (limites && !((v as number) >= limites[0] && (v as number) <= limites[1])) continue;
      if (OPCOES[chave] && !OPCOES[chave].includes(v as string)) continue;
      p[k] = v;
    }
  return p as Preferencias;
}

/** Para o fundo animado, que fica fora da tela de treino. */
export function aplicarCalma(p: Preferencias) {
  document.documentElement.toggleAttribute("data-calmo", p.reduzirEfeitos);
}

export function preferenciasSalvas(): Preferencias {
  try {
    return lerPreferencias(localStorage.getItem(CHAVE));
  } catch {
    return lerPreferencias(null);
  }
}

export function usePreferencias() {
  const [preferencias, setPreferencias] = useState(preferenciasSalvas);
  useEffect(() => aplicarCalma(preferencias), [preferencias]);
  const mudar = useCallback((m: Partial<Preferencias>) => setPreferencias((p) => {
    const novo = { ...p, ...m };
    try {
      localStorage.setItem(CHAVE, JSON.stringify(novo));
    } catch {
      // Sem armazenamento (modo privado): vale só nesta visita.
    }
    return novo;
  }), []);
  return [preferencias, mudar] as const;
}
