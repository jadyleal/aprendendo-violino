import { useEffect, useRef, useState } from "react";
import type { Execucao } from "../musica/execucao";
import type { Avaliacao } from "./avaliacao";
import type { Cena, Quadro3D } from "./cena";

export type Fonte3D = Omit<Quadro3D, "largura" | "altura" | "notas" | "sequencia">;

export function Pista3D({ execucao, avaliacao, sequencia, lerQuadro, aoTocar, aoFalhar }: {
  execucao: Execucao;
  avaliacao: Avaliacao | null;
  sequencia: number;
  /** Lida a cada quadro, sem passar pelo React. */
  lerQuadro: () => Fonte3D;
  aoTocar: () => void;
  /** O aparelho não consegue desenhar em 3D. */
  aoFalhar: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const contagem = useRef<HTMLDivElement>(null);
  const [pronta, setPronta] = useState(false);
  const atual = useRef({ lerQuadro, avaliacao, sequencia, aoFalhar });
  atual.current = { lerQuadro, avaliacao, sequencia, aoFalhar };

  useEffect(() => {
    let vivo = true;
    let pedido = 0;
    let cena: Cena | null = null;
    // Uma tela nova a cada vez: depois de fechada, a antiga não aceita outro desenho.
    const tela = document.createElement("canvas");
    area.current!.prepend(tela);
    const toque = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
    const falhar = () => vivo && atual.current.aoFalhar();
    tela.addEventListener("webglcontextlost", falhar);

    // Carregada só aqui: a biblioteca 3D é grande.
    import("./cena").then(({ Cena }) => {
      if (!vivo) return;
      cena = new Cena(tela, execucao, toque);
      setPronta(true);
      let anterior = "";
      let pintada: Avaliacao | null = null;
      let mostrada: number | null = null;
      const quadro = () => {
        pedido = requestAnimationFrame(quadro);
        const largura = tela.clientWidth;
        const altura = tela.clientHeight;
        if (!largura || !altura || !cena) return;
        const a = atual.current;
        const fonte = a.lerQuadro();
        if (fonte.contagem !== mostrada && contagem.current) {
          mostrada = fonte.contagem;
          contagem.current.textContent = mostrada === null ? "" : String(mostrada);
          // Reinicia o salto do número a cada tempo.
          contagem.current.style.animation = "none";
          void contagem.current.offsetWidth;
          contagem.current.style.animation = "";
        }
        // Parado, não redesenha: poupa bateria.
        const chave = JSON.stringify([fonte, largura, altura, a.sequencia, devicePixelRatio]);
        if (chave === anterior && pintada === a.avaliacao && !cena.animando) return;
        anterior = chave;
        pintada = a.avaliacao;
        cena.desenhar({ ...fonte, largura, altura, sequencia: a.sequencia, notas: a.avaliacao?.notas ?? null });
      };
      pedido = requestAnimationFrame(quadro);
    }).catch((e: unknown) => {
      console.warn("Sem 3D neste aparelho:", e);
      falhar();
    });
    const mover = (e: PointerEvent) => {
      if (e.pointerType === "mouse")
        cena?.apontar((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    };
    addEventListener("pointermove", mover);
    return () => {
      vivo = false;
      cancelAnimationFrame(pedido);
      removeEventListener("pointermove", mover);
      tela.removeEventListener("webglcontextlost", falhar);
      cena?.fechar();
      tela.remove();
    };
  }, [execucao]);

  return (
    <div ref={area} className="pista-3d" onClick={aoTocar} role="img"
      aria-label="Pista de notas por corda. A nota atual está descrita em texto acima.">
      {!pronta && <p role="status">Preparando a pista…</p>}
      <div ref={contagem} className="contagem" aria-hidden="true" />
    </div>
  );
}
