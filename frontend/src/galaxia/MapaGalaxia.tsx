import { useEffect, useMemo, useRef, useState } from "react";
import type { ResumoPartitura } from "../api";
import type { Galaxia, NaTela } from "./cena";
import { criarPlaneta } from "./orbitas";

/** Arrastar menos que isto ainda é um clique. */
const FOLGA_ARRASTE = 6;
/** Área de toque confortável, mesmo com o planeta longe. */
const TOQUE_MINIMO = 22;

const calmo = () => document.documentElement.hasAttribute("data-calmo");

export function MapaGalaxia({ todas, visiveis, escolhida, aoEscolher, aoFalhar }: {
  todas: ResumoPartitura[]; visiveis: ResumoPartitura[]; escolhida: number | null;
  aoEscolher: (id: number | null) => void; aoFalhar: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const cena = useRef<Galaxia | null>(null);
  const botoes = useRef(new Map<number, HTMLButtonElement>());
  const arraste = useRef<{ x: number; y: number; andou: number } | null>(null);
  const dedos = useRef(new Map<number, { x: number; y: number }>());
  const [pronta, setPronta] = useState(false);
  const planetas = useMemo(() => todas.map(criarPlaneta), [todas]);
  const atual = useRef({ aoFalhar, escolhida });
  atual.current = { aoFalhar, escolhida };

  useEffect(() => {
    let vivo = true;
    let pedido = 0;
    const tela = document.createElement("canvas");
    area.current!.prepend(tela);
    const falhar = () => vivo && atual.current.aoFalhar();
    tela.addEventListener("webglcontextlost", falhar);
    const toque = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
    import("./cena").then(({ Galaxia }) => {
      if (!vivo) return;
      cena.current = new Galaxia(tela, toque);
      setPronta(true);
      const quadro = () => {
        pedido = requestAnimationFrame(quadro);
        const largura = tela.clientWidth;
        const altura = tela.clientHeight;
        if (!largura || !altura) return;
        rotular(cena.current!.desenhar(largura, altura, calmo()), atual.current.escolhida);
      };
      pedido = requestAnimationFrame(quadro);
    }).catch((e: unknown) => {
      console.warn("Sem 3D neste aparelho:", e);
      falhar();
    });
    /** Põe cada botão sobre o seu planeta. Nome que cairia sobre outro mais próximo se esconde. */
    function rotular(lugares: Map<number, NaTela>, foco: number | null) {
      const ocupados: [number, number, number, number][] = [];
      const ordem = [...botoes.current].map(([id, b]) => ({ id, b, l: lugares.get(id) }))
        .sort((a, b) => (a.l?.distancia ?? Infinity) - (b.l?.distancia ?? Infinity));
      ordem.forEach(({ b, l }, k) => {
        b.hidden = !l;
        if (!l) return;
        const r = Math.max(TOQUE_MINIMO, l.raio * 1.15);
        b.style.transform = `translate(${(l.x - r).toFixed(1)}px, ${(l.y - r).toFixed(1)}px)`;
        b.style.width = b.style.height = `${(2 * r).toFixed(1)}px`;
        b.style.zIndex = String(1000 - k);
        const nome = b.firstElementChild as HTMLElement;
        const [w, h] = [nome.offsetWidth, nome.offsetHeight];
        const caixa: [number, number, number, number] = [l.x - w / 2, l.y + r, l.x + w / 2, l.y + r + h];
        const cobre = ocupados.some(([a, c, d, e]) => caixa[0] < d && caixa[2] > a && caixa[1] < e && caixa[3] > c);
        const apagado = foco !== null || cobre;
        nome.classList.toggle("apagado", apagado);
        if (!apagado) ocupados.push(caixa);
      });
    }
    return () => {
      vivo = false;
      cancelAnimationFrame(pedido);
      tela.removeEventListener("webglcontextlost", falhar);
      cena.current?.fechar();
      cena.current = null;
      tela.remove();
    };
  }, []);

  useEffect(() => cena.current?.definir(planetas, visiveis.map((p) => p.id)), [pronta, planetas, visiveis]);
  useEffect(() => cena.current?.escolher(escolhida), [pronta, escolhida]);

  // A roda precisa impedir a rolagem da página, o que o React não permite por padrão.
  useEffect(() => {
    const alvo = area.current!;
    const rolar = (e: WheelEvent) => {
      e.preventDefault();
      cena.current?.aproximar(Math.exp(e.deltaY * 0.001));
    };
    const apontar = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !calmo())
        cena.current?.apontar((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    };
    alvo.addEventListener("wheel", rolar, { passive: false });
    addEventListener("pointermove", apontar);
    return () => {
      alvo.removeEventListener("wheel", rolar);
      removeEventListener("pointermove", apontar);
    };
  }, []);

  const parar = (sim: boolean) => {
    if (cena.current) cena.current.parada = sim;
  };
  const distancia = () => {
    const [a, b] = [...dedos.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  return (
    <div ref={area} className="mapa"
      onPointerDown={(e) => {
        dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        arraste.current = { x: e.clientX, y: e.clientY, andou: dedos.current.size > 1 ? Infinity : 0 };
      }}
      onPointerMove={(e) => {
        const a = arraste.current;
        if (!a || !dedos.current.has(e.pointerId)) return;
        const antes = distancia();
        dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (dedos.current.size > 1) {
          if (antes) cena.current?.aproximar(antes / Math.max(1, distancia()));
          return;
        }
        const [dx, dy] = [e.clientX - a.x, e.clientY - a.y];
        a.andou += Math.abs(dx) + Math.abs(dy);
        a.x = e.clientX;
        a.y = e.clientY;
        if (a.andou < FOLGA_ARRASTE) return;
        // Só prende o ponteiro ao arrastar: antes disso, o clique é do planeta.
        e.currentTarget.setPointerCapture(e.pointerId);
        cena.current?.girar(dx, dy);
      }}
      onPointerUp={(e) => dedos.current.delete(e.pointerId)}
      onPointerCancel={(e) => dedos.current.delete(e.pointerId)}
      onClickCapture={(e) => {
        if ((arraste.current?.andou ?? 0) < FOLGA_ARRASTE) return;
        e.stopPropagation();
        e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget || e.target instanceof HTMLCanvasElement) aoEscolher(null);
      }}>
      {!pronta && <p role="status">Preparando a galáxia…</p>}
      <ul>
        {visiveis.map((p) => (
          <li key={p.id}>
            <button type="button" hidden className="planeta" aria-expanded={escolhida === p.id}
              aria-label={`${p.titulo}${p.favorita ? ", favorita" : ""}`}
              ref={(b) => {
                if (b) botoes.current.set(p.id, b);
                else botoes.current.delete(p.id);
              }}
              onClick={(e) => {
                // Pelo teclado não há arraste a descartar.
                if (e.detail === 0) arraste.current = null;
                aoEscolher(escolhida === p.id ? null : p.id);
              }}
              onPointerEnter={() => parar(true)} onPointerLeave={() => parar(false)}
              onFocus={() => parar(true)} onBlur={() => parar(false)}>
              <span>{p.titulo}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
