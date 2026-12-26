import { type RefObject, useEffect, useRef, useState } from "react";
import type { Constelacao, NaTela } from "./cena";
import type { Estrela } from "./pontos";

const FOLGA_ARRASTE = 6;
const TOQUE_MINIMO = 24;
const MENU_PX = 84;

const calmo = () => document.documentElement.hasAttribute("data-calmo");

export interface NomeDaEstrela { titulo: string; resumo: string; situacao: string }

/** As lições no céu. Cada estrela é um link de verdade, posto sobre o desenho. */
export function MapaConstelacao({ estrelas, nomes, acima, abaixo, aoFalhar }: {
  /** Painéis que o desenho não pode invadir. */
  acima: RefObject<HTMLElement | null>; abaixo: RefObject<HTMLElement | null>;
  estrelas: Estrela[]; nomes: NomeDaEstrela[]; aoFalhar: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const cena = useRef<Constelacao | null>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const arraste = useRef<{ x: number; y: number; andou: number } | null>(null);
  const [pronta, setPronta] = useState(false);
  const atual = useRef({ aoFalhar, estrelas });
  atual.current = { aoFalhar, estrelas };

  useEffect(() => {
    let vivo = true;
    let pedido = 0;
    const tela = document.createElement("canvas");
    area.current!.prepend(tela);
    const falhar = () => vivo && atual.current.aoFalhar();
    tela.addEventListener("webglcontextlost", falhar);
    const toque = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
    import("./cena").then(({ Constelacao }) => {
      if (!vivo) return;
      cena.current = new Constelacao(tela, toque);
      cena.current.definir(atual.current.estrelas);
      setPronta(true);
      const quadro = () => {
        pedido = requestAnimationFrame(quadro);
        const [largura, altura] = [tela.clientWidth, tela.clientHeight];
        if (!largura || !altura) return;
        const topo = acima.current?.getBoundingClientRect().bottom ?? 0;
        // Com a tela baixa, o painel de baixo sobe para o canto: aí o limite é o menu.
        const painel = abaixo.current?.getBoundingClientRect().top ?? altura;
        const base = Math.min(altura - MENU_PX, painel > topo ? painel : altura);
        posicionar(cena.current!.desenhar(largura, altura, topo + 16, base, calmo()), largura, altura > largura);
      };
      pedido = requestAnimationFrame(quadro);
    }).catch((e: unknown) => {
      console.warn("Sem 3D neste aparelho:", e);
      falhar();
    });
    function posicionar(lugares: NaTela[], largura: number, emPe: boolean) {
      lugares.forEach((l, k) => {
        const a = links.current[k];
        if (!a) return;
        const r = Math.max(TOQUE_MINIMO, l.raio);
        a.style.transform = `translate(${(l.x - r).toFixed(1)}px, ${(l.y - r).toFixed(1)}px)`;
        a.style.width = a.style.height = `${(2 * r).toFixed(1)}px`;
        const nome = a.firstElementChild as HTMLElement;
        // Em pé, o nome vai para o lado de fora do "f": embaixo, cobriria a estrela vizinha.
        nome.classList.toggle("esquerda", emPe && l.x < largura / 2);
        nome.classList.toggle("direita", emPe && l.x >= largura / 2);
        const sobra = Math.min(l.x, largura - l.x) - r - 4;
        nome.style.maxWidth = emPe ? `${Math.min(128, sobra).toFixed(0)}px` : "";
        if (emPe) {
          nome.style.translate = "";
          return;
        }
        // O nome não sai pela lateral da tela.
        const meia = nome.offsetWidth / 2 + 8;
        const x = Math.min(largura - meia, Math.max(meia, l.x)) - l.x;
        nome.style.translate = `${x.toFixed(1)}px 0`;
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
  }, [acima, abaixo]);

  useEffect(() => cena.current?.definir(estrelas), [estrelas]);

  const apontar = (k: number | null) => {
    if (cena.current) cena.current.apontada = k;
  };

  return (
    <div ref={area} className="mapa"
      onPointerDown={(e) => { arraste.current = { x: e.clientX, y: e.clientY, andou: 0 }; }}
      onPointerMove={(e) => {
        const a = arraste.current;
        if (!a || !e.buttons) return;
        const [dx, dy] = [e.clientX - a.x, e.clientY - a.y];
        a.andou += Math.abs(dx) + Math.abs(dy);
        a.x = e.clientX;
        a.y = e.clientY;
        if (a.andou < FOLGA_ARRASTE) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        cena.current?.girar(dx, dy);
      }}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        // Soltar o arraste sobre uma estrela não abre a lição. Pelo teclado (detail 0) não há arraste.
        if (e.detail === 0 || (arraste.current?.andou ?? 0) < FOLGA_ARRASTE) return;
        e.stopPropagation();
        e.preventDefault();
      }}>
      {!pronta && <p role="status">Preparando o céu…</p>}
      <ol className={pronta ? "" : "so-leitor"}>
        {estrelas.map((e, k) => (
          <li key={e.topico}>
            <a className={`astro${e.acesa ? " acesa" : ""}`} href={`#/teoria/${e.topico}`}
              ref={(a) => { links.current[k] = a; }}
              onPointerEnter={() => apontar(k)} onPointerLeave={() => apontar(null)}
              onFocus={() => apontar(k)} onBlur={() => apontar(null)}>
              <span>
                <strong>{nomes[k]!.titulo}</strong>
                <small>{nomes[k]!.resumo}</small>
                <em>{nomes[k]!.situacao}</em>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
