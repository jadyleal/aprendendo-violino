import { useEffect, useRef } from "react";
import type { Execucao } from "../musica/execucao";
import type { Avaliacao } from "./avaliacao";
import { type Quadro, desenhar } from "./desenho";

type Fonte = Omit<Quadro, "largura" | "altura" | "notas">;

interface Props {
  execucao: Execucao;
  vertical: boolean;
  avaliacao: Avaliacao | null;
  /** Lida a cada quadro, sem passar pelo React. */
  lerQuadro: () => Fonte;
  aoTocar: () => void;
}

export function Pista({ execucao, vertical, avaliacao, lerQuadro, aoTocar }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ler = useRef(lerQuadro);
  ler.current = lerQuadro;
  const julgadas = useRef(avaliacao);
  julgadas.current = avaliacao;

  useEffect(() => {
    const tela = canvas.current!;
    const g = tela.getContext("2d");
    if (!g) return;
    let pedido = 0;
    let anterior = "";
    let pintada: Avaliacao | null = null;
    const quadro = () => {
      pedido = requestAnimationFrame(quadro);
      const largura = tela.clientWidth;
      const altura = tela.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const q: Quadro = { ...ler.current(), largura, altura, notas: julgadas.current?.notas ?? null };
      // Parado, não redesenha: poupa bateria.
      const chave = JSON.stringify([q, dpr]);
      if ((chave === anterior && pintada === julgadas.current) || !largura) return;
      pintada = julgadas.current;
      anterior = chave;
      const w = Math.round(largura * dpr);
      const h = Math.round(altura * dpr);
      if (tela.width !== w || tela.height !== h) {
        tela.width = w;
        tela.height = h;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      desenhar(g, execucao, q);
    };
    pedido = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(pedido);
  }, [execucao]);

  return (
    <canvas ref={canvas} className={`pista ${vertical ? "vertical" : "horizontal"}`}
      onClick={aoTocar} role="img"
      aria-label="Pista de notas por corda. A nota atual está descrita em texto acima." />
  );
}
