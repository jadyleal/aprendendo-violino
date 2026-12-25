import type { OpenSheetMusicDisplay, VexFlowGraphicalNote } from "opensheetmusicdisplay";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Posicao } from "../editor/estado";
import type { NotaDigitada } from "../musica/digitacao";
import { gerarMusicXml } from "../musica/musicxml";
import type { Conteudo, Corda } from "../musica/tipos";

/** Iguais às variáveis de estilos.css. */
export const COR_CORDA: Record<Corda, string> = {
  sol: "#3ddc84", re: "#4aa8ff", la: "#c07bff", mi: "#ff9d3c",
};
const COR_PAUTA = "#dfe3ff";
export const COR_PROBLEMA = "#ff8095";
const LARGURA_CELULAR = 600;

interface Props {
  conteudo: Conteudo;
  digitacoes: (NotaDigitada | null)[][];
  selecao: Posicao;
  aoSelecionar: (posicao: Posicao) => void;
  /** Altura limitada, com rolagem própria que acompanha a seleção. */
  compacta?: boolean;
  /** Presa ao topo enquanto a página rola. */
  fixa?: boolean;
  /** Compassos a conferir, marcados na pauta. */
  duvidas?: ReadonlySet<number>;
  /** Resultado da gravação por nota ("compasso/figura"), virando a classe v-<valor>. */
  marcas?: ReadonlyMap<string, string>;
  rotulo?: string;
  /** Desenha só estes compassos, do primeiro ao último. */
  trecho?: readonly [number, number] | null;
}

/** Só os compassos do trecho, sem ligadura solta no fim. */
function recortar(conteudo: Conteudo, [primeiro, ultimo]: readonly [number, number]): Conteudo {
  const compassos = conteudo.compassos.slice(primeiro, ultimo + 1);
  return {
    ...conteudo, andamentos: primeiro ? [] : conteudo.andamentos,
    compassos: compassos.map((c, k) => (k < compassos.length - 1 ? c : {
      ...c, eventos: c.eventos.map((e, i) => (i < c.eventos.length - 1 ? e : { ...e, ligada: false })),
    })),
  };
}

const NENHUMA: ReadonlySet<number> = new Set();
const SEM_MARCAS: ReadonlyMap<string, string> = new Map();

const chave = (p: Posicao) => `${p.c}/${p.i}`;

export function Pauta({
  conteudo, digitacoes, selecao, aoSelecionar, compacta = false, fixa = false, duvidas = NENHUMA,
  marcas = SEM_MARCAS,
  rotulo = "Partitura. As notas também estão na lista do compasso, abaixo.", trecho = null,
}: Props) {
  const area = useRef<HTMLDivElement>(null);
  const osmd = useRef<OpenSheetMusicDisplay | null>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState(false);
  const primeiro = trecho?.[0] ?? 0;
  const ultimo = trecho?.[1] ?? conteudo.compassos.length - 1;
  const xml = useMemo(() => gerarMusicXml(
    recortar(conteudo, [primeiro, ultimo]), digitacoes.slice(primeiro, ultimo + 1), primeiro + 1),
  [conteudo, digitacoes, primeiro, ultimo]);
  const atual = useRef({ digitacoes, selecao, duvidas, primeiro, marcas });
  atual.current = { digitacoes, selecao, duvidas, primeiro, marcas };

  useEffect(() => {
    let vivo = true;
    // Carregado só aqui: a biblioteca de partituras é grande.
    import("opensheetmusicdisplay").then(({ OpenSheetMusicDisplay }) => {
      if (!vivo || !area.current) return;
      const o = new OpenSheetMusicDisplay(area.current, {
        autoResize: true, backend: "svg", drawTitle: false, drawSubtitle: false,
        drawComposer: false, drawLyricist: false, drawPartNames: false, autoBeam: true,
        defaultColorMusic: COR_PAUTA, disableCursor: true,
        // No meio da linha, o número do compasso se confunde com o do dedo.
        drawMeasureNumbersOnlyAtSystemStart: true,
        onRender: () => {
          if (!vivo || !osmd.current || !area.current) return;
          decorar(osmd.current, atual.current.digitacoes, atual.current.primeiro);
          marcar(area.current, atual.current.duvidas);
          pintarMarcas(area.current, atual.current.marcas);
          destacar(area.current, atual.current.selecao);
        },
      });
      o.EngravingRules.StaffLineColor = "#7d86b8";
      o.EngravingRules.LedgerLineColorDefault = "#7d86b8";
      osmd.current = o;
      setPronto(true);
    }, () => vivo && setErro(true));
    return () => {
      vivo = false;
      osmd.current?.destroy();
      osmd.current = null;
    };
  }, []);

  useEffect(() => {
    const o = osmd.current;
    if (!pronto || !o) return;
    o.load(xml).then(() => {
      if (osmd.current !== o) return;
      o.Zoom = area.current!.clientWidth < LARGURA_CELULAR ? 0.8 : 1.1;
      o.render();
      setErro(false);
    }).catch((e: unknown) => {
      // Uma edição mais nova cancela a carga anterior; isso não é falha.
      if (e instanceof Error && e.name === "AbortError") return;
      console.error(e);
      setErro(true);
    });
  }, [xml, pronto]);

  useEffect(() => {
    if (area.current) destacar(area.current, selecao);
  }, [selecao]);

  useEffect(() => {
    if (area.current) marcar(area.current, duvidas);
  }, [duvidas]);

  useEffect(() => {
    if (area.current) pintarMarcas(area.current, marcas);
  }, [marcas]);

  function clicar(evento: React.MouseEvent) {
    const alvo = (evento.target as Element).closest<SVGElement>("[data-evento]");
    if (!alvo) return;
    const [c, i] = alvo.dataset.evento!.split("/").map(Number);
    aoSelecionar({ c: c!, i: i! });
  }

  return (
    <div className={`pauta${compacta ? " compacta" : ""}${fixa ? " fixa" : ""}`}
      // Com rolagem própria, precisa receber foco para rolar pelo teclado.
      {...(compacta && { tabIndex: 0, role: "group", "aria-label": "Partitura" })}>
      {erro && <p className="erro" role="alert">Não foi possível desenhar a partitura.</p>}
      {!pronto && !erro && <p role="status">Preparando a partitura…</p>}
      <div ref={area} onClick={clicar} role="img" aria-label={rotulo} />
    </div>
  );
}

/** Pinta cada nota com a cor da corda e cria uma área de toque em volta dela. */
function decorar(
  osmd: OpenSheetMusicDisplay, digitacoes: (NotaDigitada | null)[][], primeiro: number,
) {
  osmd.GraphicSheet.MeasureList.forEach((pautas, k) => {
    const c = primeiro + k;
    const notas = pautas[0]?.staffEntries.flatMap((x) =>
      x.graphicalVoiceEntries.flatMap((v) => v.notes)) ?? [];
    notas.forEach((n, i) => {
      const nota = n as VexFlowGraphicalNote;
      const grupo = nota.getSVGGElement();
      if (!grupo) return;
      const d = digitacoes[c]?.[i];
      if (d)
        nota.setColor(d.digitacao ? COR_CORDA[d.digitacao.corda] : COR_PROBLEMA, {
          applyToNoteheads: true, applyToStem: false, applyToBeams: false, applyToFlag: false,
          applyToLedgerLines: false, applyToModifiers: false, applyToTies: false,
          applyToLyrics: false, applyToSlurs: false,
        });
      const caixa = grupo.getBBox();
      const alvo = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      const largura = Math.max(caixa.width + 8, 26);
      const altura = Math.max(caixa.height + 12, 44);
      alvo.setAttribute("x", String(caixa.x + caixa.width / 2 - largura / 2));
      alvo.setAttribute("y", String(caixa.y + caixa.height / 2 - altura / 2));
      alvo.setAttribute("width", String(largura));
      alvo.setAttribute("height", String(altura));
      alvo.setAttribute("rx", "5");
      alvo.setAttribute("class", "alvo");
      grupo.prepend(alvo);
      grupo.dataset.evento = chave({ c, i });
    });
  });
}

function marcar(area: HTMLElement, duvidas: ReadonlySet<number>) {
  for (const grupo of area.querySelectorAll<SVGElement>("[data-evento]"))
    grupo.classList.toggle("duvida", duvidas.has(Number(grupo.dataset.evento!.split("/")[0])));
}

function pintarMarcas(area: HTMLElement, marcas: ReadonlyMap<string, string>) {
  for (const grupo of area.querySelectorAll<SVGElement>("[data-evento]")) {
    const marca = marcas.get(grupo.dataset.evento!);
    if (grupo.dataset.marca === marca) continue;
    if (grupo.dataset.marca) grupo.classList.remove(`v-${grupo.dataset.marca}`);
    if (marca) {
      grupo.classList.add(`v-${marca}`);
      grupo.dataset.marca = marca;
    } else delete grupo.dataset.marca;
  }
}

function destacar(area: HTMLElement, selecao: Posicao) {
  area.querySelector(".selecionado")?.classList.remove("selecionado");
  const grupo = area.querySelector(`[data-evento="${chave(selecao)}"]`);
  if (!grupo) return;
  grupo.classList.add("selecionado");
  const quadro = area.closest(".compacta");
  if (!quadro) {
    grupo.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    return;
  }
  // Rola só a pauta, nunca a página: a pista precisa ficar parada.
  const alvo = grupo.getBoundingClientRect();
  const visivel = quadro.getBoundingClientRect();
  if (alvo.top < visivel.top + 10 || alvo.bottom > visivel.bottom - 30)
    quadro.scrollTop += alvo.top - visivel.top - 60;
}
