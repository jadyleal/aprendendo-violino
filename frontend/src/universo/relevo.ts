/** Painéis e cartões inclinam para o ponteiro, com um reflexo que o acompanha. */

import { useEffect } from "react";

const ALVOS = ".painel, .celular, .continuar, .ficha, .partituras li, .dia-de-treino";
/** Enquanto se escreve, arrasta ou lê a pauta, nada se mexe. */
const PARADOS = "input, select, textarea, .pauta, .violino, .gaveta, .treino, audio, meter";
const MAXIMO_GRAUS = 7;

/** Quanto maior o painel, menos inclina: a borda anda sempre poucos pixels. */
export const grausDoPainel = (largura: number, altura: number) => Math.min(MAXIMO_GRAUS, 1500 / Math.max(largura, altura, 1));

export function useRelevo() {
  useEffect(() => {
    if (!globalThis.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    let atual: HTMLElement | null = null;
    const soltar = () => {
      atual?.style.setProperty("--rx", "0deg");
      atual?.style.setProperty("--ry", "0deg");
      atual?.classList.remove("apontado");
      atual = null;
    };
    const mover = (e: PointerEvent) => {
      const alvo = e.target instanceof Element ? e.target : null;
      const painel = document.documentElement.hasAttribute("data-calmo") || alvo?.closest(PARADOS) || e.buttons
        ? null : alvo?.closest<HTMLElement>(ALVOS) ?? null;
      if (painel !== atual) soltar();
      if (!painel) return;
      atual = painel;
      const r = painel.getBoundingClientRect();
      const [x, y] = [(e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height];
      const graus = grausDoPainel(painel.offsetWidth, painel.offsetHeight);
      painel.classList.add("apontado");
      painel.style.setProperty("--rx", `${((0.5 - y) * graus).toFixed(2)}deg`);
      painel.style.setProperty("--ry", `${((x - 0.5) * graus).toFixed(2)}deg`);
      painel.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      painel.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    };
    addEventListener("pointermove", mover, { passive: true });
    document.documentElement.addEventListener("pointerleave", soltar);
    return () => {
      soltar();
      removeEventListener("pointermove", mover);
      document.documentElement.removeEventListener("pointerleave", soltar);
    };
  }, []);
}
