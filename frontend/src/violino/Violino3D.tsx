import { useEffect, useRef, useState } from "react";
import { COR_CORDA } from "../componentes/Pauta";
import { temWebGL } from "../galaxia/vista";
import { CORDAS } from "../musica/digitacao";
import type { CenaViolino, Pedido, Vista } from "./cena";
import { type Lugar, distanciaDaPestana, meiaLarguraDoEspelho, xDaCorda } from "./medidas";

const calmo = () => document.documentElement.hasAttribute("data-calmo");

/** O violino com o dedo aceso. O lugar também deve estar escrito perto: aqui é só o desenho. */
export function Violino3D({ atual, proximo = null, alcance = 7, controles = true, className = "" }: {
  atual: Lugar | null;
  /** Aparece como um anel. */
  proximo?: Lugar | null;
  /** Semitom mais alto que a vista do braço precisa mostrar. */
  alcance?: number;
  controles?: boolean;
  className?: string;
}) {
  const [em3d, setEm3d] = useState(temWebGL);
  const [vista, setVista] = useState<Vista>("braco");
  const [pronta, setPronta] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const cena = useRef<CenaViolino | null>(null);
  const ponto = useRef<{ x: number; y: number } | null>(null);
  const pedido = useRef<Omit<Pedido, "calmo">>({ atual, proximo, vista, alcance });
  pedido.current = { atual, proximo, vista, alcance };

  useEffect(() => {
    if (!em3d) return;
    let vivo = true;
    let quadroPedido = 0;
    let visivel = true;
    const tela = document.createElement("canvas");
    area.current!.prepend(tela);
    const falhar = () => vivo && setEm3d(false);
    tela.addEventListener("webglcontextlost", falhar);
    // Fora da vista, não gasta a placa de vídeo.
    const olheiro = new IntersectionObserver(([e]) => { visivel = e!.isIntersecting; });
    olheiro.observe(tela);
    const toque = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
    import("./cena").then(({ CenaViolino }) => {
      if (!vivo) return;
      cena.current = new CenaViolino(tela, toque);
      setPronta(true);
      const quadro = () => {
        quadroPedido = requestAnimationFrame(quadro);
        const [largura, altura] = [tela.clientWidth, tela.clientHeight];
        if (visivel && largura && altura)
          cena.current!.desenhar(largura, altura, { ...pedido.current, calmo: calmo() });
      };
      quadroPedido = requestAnimationFrame(quadro);
    }).catch((e: unknown) => {
      console.warn("Sem 3D neste aparelho:", e);
      falhar();
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(quadroPedido);
      olheiro.disconnect();
      tela.removeEventListener("webglcontextlost", falhar);
      cena.current?.fechar();
      cena.current = null;
      tela.remove();
    };
  }, [em3d]);

  if (!em3d)
    return <div className={`violino plano ${className}`}><BracoPlano atual={atual} proximo={proximo} alcance={alcance} /></div>;
  return (
    <div className={`violino ${className}`}>
      <div ref={area} className="violino-tela" aria-hidden="true"
        onPointerDown={(e) => {
          ponto.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = ponto.current;
          if (!p || !e.buttons) return;
          cena.current?.girar(e.clientX - p.x, e.clientY - p.y);
          ponto.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => { ponto.current = null; }}
        onPointerCancel={() => { ponto.current = null; }}
        onDoubleClick={() => cena.current?.endireitar()}>
        {!pronta && <p>Preparando o violino…</p>}
      </div>
      {controles && (
        <div className="violino-controles">
          {([["braco", "Braço"], ["inteiro", "Violino inteiro"]] as const).map(([v, nome]) => (
            <button key={v} type="button" className="secundario" aria-pressed={vista === v} onClick={() => {
              cena.current?.endireitar();
              setVista(v);
            }}>{nome}</button>
          ))}
          <span className="suave">Arraste para girar.</span>
        </div>
      )}
    </div>
  );
}

/** Reserva sem 3D: o braço visto de frente, nas mesmas medidas. */
function BracoPlano({ atual, proximo, alcance }: { atual: Lugar | null; proximo: Lugar | null; alcance: number }) {
  const fim = Math.max(120, distanciaDaPestana(alcance) + 16);
  const onde = (l: Lugar) => {
    const y = distanciaDaPestana(l.semitons);
    return { cx: xDaCorda(l.corda, -y), cy: y };
  };
  const cor = (k: number) => COR_CORDA[CORDAS[k]!.id];
  return (
    <svg viewBox={`-40 -14 80 ${fim + 14}`} aria-hidden="true">
      <polygon fill="#1b181f" points={`-12,0 12,0 ${meiaLarguraDoEspelho(-fim)},${fim} ${-meiaLarguraDoEspelho(-fim)},${fim}`} />
      <line x1="-12" x2="12" y1="0" y2="0" stroke="#e8c98f" strokeWidth="2" />
      {CORDAS.map((c, k) => (
        <g key={c.id}>
          <line x1={xDaCorda(k, 0)} x2={xDaCorda(k, -fim)} y1="0" y2={fim} stroke={cor(k)}
            strokeWidth={atual?.corda === k ? 1.6 : 0.7} />
          <text x={(k - 1.5) * 13} y="-5" fill={cor(k)} fontSize="7" fontWeight="700" textAnchor="middle">{c.nome}</text>
        </g>
      ))}
      {proximo && <circle {...onde(proximo)} r="3.4" fill="none" stroke={cor(proximo.corda)} strokeWidth="1" />}
      {atual && (
        <>
          <circle {...onde(atual)} r="4.4" fill={cor(atual.corda)} />
          <text x={onde(atual).cx} y={onde(atual).cy + 2.4} fontSize="7" fontWeight="800" textAnchor="middle">{atual.texto}</text>
        </>
      )}
    </svg>
  );
}
