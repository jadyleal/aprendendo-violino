import { useEffect, useRef, useState } from "react";
import { Salto } from "../componentes/Salto";
import { UniversoPlano } from "../componentes/UniversoPlano";
import { temWebGL } from "../galaxia/vista";
import { ancoraAtual, cenarioAtual } from "./cenario";
import type { CenaUniverso } from "./cena";

const calmo = () => document.documentElement.hasAttribute("data-calmo");

/** Fundo 3D de todas as telas. Sem WebGL, fica o fundo plano. */
export function Universo({ rota }: { rota: string }) {
  const [em3d, setEm3d] = useState(temWebGL);
  const [pronto, setPronto] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const cena = useRef<CenaUniverso | null>(null);

  useEffect(() => {
    if (!em3d) return;
    let vivo = true;
    let pedido = 0;
    const tela = document.createElement("canvas");
    area.current!.append(tela);
    const falhar = () => vivo && setEm3d(false);
    tela.addEventListener("webglcontextlost", falhar);
    const ponteiro = { x: 0, y: 0 };
    const apontar = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      ponteiro.x = (e.clientX / innerWidth) * 2 - 1;
      ponteiro.y = (e.clientY / innerHeight) * 2 - 1;
    };
    addEventListener("pointermove", apontar, { passive: true });
    const toque = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
    import("./cena").then(({ CenaUniverso }) => {
      if (!vivo) return;
      const c = (cena.current = new CenaUniverso(tela, toque));
      let antes = "";
      const quadro = () => {
        pedido = requestAnimationFrame(quadro);
        const [largura, altura] = [tela.clientWidth, tela.clientHeight];
        if (!largura || !altura) return;
        const r = ancoraAtual()?.getBoundingClientRect();
        const lugar = r?.width ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
        const parado = calmo();
        if (parado) {
          // Sem animação, só redesenha quando algo muda.
          const agora = JSON.stringify([largura, altura, lugar, scrollY, cenarioAtual()]);
          if (agora === antes && c.quieta) return;
          antes = agora;
        } else antes = "";
        c.desenhar(largura, altura, { cenario: cenarioAtual(), lugar, ponteiro, rolagem: scrollY, calmo: parado });
        document.documentElement.dataset.qualidade = String(c.qualidade);
      };
      pedido = requestAnimationFrame(quadro);
      setPronto(true);
    }).catch((e: unknown) => {
      console.warn("Sem 3D neste aparelho:", e);
      falhar();
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(pedido);
      removeEventListener("pointermove", apontar);
      tela.removeEventListener("webglcontextlost", falhar);
      cena.current?.fechar();
      cena.current = null;
      tela.remove();
    };
  }, [em3d]);

  const anterior = useRef(rota);
  useEffect(() => {
    if (anterior.current === rota) return;
    anterior.current = rota;
    cena.current?.saltar();
  }, [rota]);

  return (
    <>
      {!pronto || !em3d ? <UniversoPlano /> : null}
      {em3d ? <div ref={area} className={`universo-3d${pronto ? " pronto" : ""}`} aria-hidden="true" /> : <Salto rota={rota} />}
    </>
  );
}
