import { useEffect, useRef } from "react";
import type { Batida } from "./batida";

const ANGULO = 32;

/** Metrônomo desenhado: a haste chega a um dos lados exatamente em cada tempo. */
export function Pendulo({ ler, parado, total }: {
  /** Lida a cada quadro; nula quando não há tempo a marcar. */
  ler: () => Batida | null;
  /** Sem balanço: só as luzes dos tempos. */
  parado: boolean;
  total: number;
}) {
  const haste = useRef<SVGGElement>(null);
  const luzes = useRef<HTMLDivElement>(null);
  const lerAgora = useRef(ler);
  lerAgora.current = ler;

  useEffect(() => {
    let pedido = 0;
    let lado = 1;
    let anterior: Batida | null = null;
    const quadro = () => {
      pedido = requestAnimationFrame(quadro);
      const b = lerAgora.current();
      // Troca de lado a cada tempo, mesmo quando um trecho repetido volta ao começo.
      if (b && anterior && (b.indice !== anterior.indice || b.fase < anterior.fase)) lado = -lado;
      const mudou = b?.indice !== anterior?.indice;
      anterior = b;
      const angulo = b && !parado ? lado * ANGULO * Math.cos(Math.PI * b.fase) : 0;
      haste.current?.setAttribute("transform", `rotate(${angulo.toFixed(2)} 60 58)`);
      if (mudou)
        luzes.current?.childNodes.forEach((n, k) =>
          (n as HTMLElement).classList.toggle("aceso", k === b?.indice));
    };
    pedido = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(pedido);
  }, [parado, total]);

  return (
    <div className="pendulo" aria-hidden="true">
      <svg viewBox="0 0 120 64" width="120" height="64">
        <path className="arco" d="M 31.4 12.2 A 54 54 0 0 1 88.6 12.2" />
        <g ref={haste}>
          <line x1="60" y1="58" x2="60" y2="8" />
          <circle className="peso" cx="60" cy="18" r="7" />
        </g>
        <circle className="eixo" cx="60" cy="58" r="4" />
      </svg>
      <div ref={luzes} className="tempos">
        {Array.from({ length: total }, (_, k) => <i key={k} />)}
      </div>
    </div>
  );
}
