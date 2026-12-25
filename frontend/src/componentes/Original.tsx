import { useEffect, useRef, useState } from "react";
import { type Importacao, lerImportacao, urlDaLinha, urlDaPagina } from "../api";
import type { Lugar } from "../musica/importar";
import type { Situacao } from "./Setores";

type Paginas = Importacao["paginas"];

/** Um setor da conferência desenhado sobre a foto. */
export interface Marca {
  id: number;
  numero: number;
  lugar: Lugar;
  situacao: Situacao;
}

/** Cantos do setor na foto. A linha pode estar inclinada ou em perspectiva. */
function cantosDoSetor({ linha, inicio, fim }: Lugar, linhas: Paginas[number]["linhas"]) {
  const dados = linhas[linha];
  if (!dados?.quadro) return null;
  const [ce, cd, bd, be] = dados.quadro as [Ponto, Ponto, Ponto, Ponto];
  const [a, b] = dados.alargada ? [0, 1] : [inicio, fim];
  return [entre(ce, cd, a), entre(ce, cd, b), entre(be, bd, b), entre(be, bd, a)];
}
type Ponto = [number, number];
const entre = (p: Ponto, q: Ponto, f: number): Ponto =>
  [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];

/** Imagens enviadas pelo usuário, guardadas sem alteração. As marcas ficam por cima. */
export function Original({ importacao, paginas, marcas = [], atual, aoEscolher }: {
  importacao: number; paginas: Paginas; marcas?: Marca[]; atual?: number;
  aoEscolher?: (id: number) => void;
}) {
  const [ampliado, setAmpliado] = useState(false);
  const folhas = useRef<HTMLDivElement>(null);
  const [carregadas, setCarregadas] = useState(0);
  // Rola só a caixa da foto, nunca a página.
  useEffect(() => {
    const caixa = folhas.current;
    const marca = caixa?.querySelector(".marca-setor.atual");
    if (!caixa || !marca) return;
    const m = marca.getBoundingClientRect();
    const v = caixa.getBoundingClientRect();
    caixa.scrollTop += m.top + m.height / 2 - (v.top + v.height / 2);
    caixa.scrollLeft += m.left + m.width / 2 - (v.left + v.width / 2);
  }, [atual, ampliado, carregadas]);
  const imagens = paginas.flatMap((p, k) => (p.tipo === "imagem" ? [{ ...p, k }] : []));
  if (!imagens.length) return null;
  return (
    <section className="original" aria-label="Original">
      <div className="cabecalho">
        <h2>Original</h2>
        <button type="button" className="secundario" aria-pressed={ampliado}
          onClick={() => setAmpliado(!ampliado)}>Ampliar</button>
      </div>
      <div ref={folhas} className={ampliado ? "folhas ampliado" : "folhas"} tabIndex={0} role="group"
        aria-label="Páginas do original">
        {imagens.map((p) => (
          <figure key={p.k}>
            <div className="folha">
              <img src={urlDaPagina(importacao, p.k)} alt={`Original: ${p.nome}`}
                onLoad={() => setCarregadas((n) => n + 1)} />
              {/* Os mesmos setores têm botões no painel, para quem usa teclado ou leitor de tela. */}
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                {marcas.filter((m) => m.lugar.pagina === p.k)
                  .sort((a, b) => Number(a.id === atual) - Number(b.id === atual))
                  .map((m) => {
                    const cantos = cantosDoSetor(m.lugar, p.linhas);
                    return cantos && (
                      <polygon key={m.id} points={cantos.map((x) => x.join()).join(" ")}
                        className={`marca-setor ${m.situacao}${m.id === atual ? " atual" : ""}`}
                        onClick={() => aoEscolher?.(m.id)}>
                        <title>{`Setor ${m.numero}`}</title>
                      </polygon>
                    );
                  })}
              </svg>
            </div>
            {p.erro && <figcaption className="erro">{p.erro}</figcaption>}
          </figure>
        ))}
      </div>
    </section>
  );
}

/** A linha da foto ampliada, com o setor em destaque e o resto apagado. */
export function LinhaDoOriginal({ importacao, lugar, linha, titulo }: {
  importacao: number; lugar: Lugar; linha: Paginas[number]["linhas"][number]; titulo: string;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const naLinha = (f: number) => linha.inicio + f * (linha.fim - linha.inicio);
  // O primeiro setor inclui a clave, que fica na borda; os demais ganham uma folga.
  const a = Math.max(0, naLinha(lugar.inicio) - 0.008);
  const b = Math.min(1, naLinha(lugar.fim) + 0.008);
  // O setor ocupa quase toda a largura, sem ampliar além do que a imagem aguenta.
  const largura = Math.min(260, Math.max(100, 92 / (b - a)));
  useEffect(() => {
    const c = caixa.current;
    if (c) c.scrollLeft = ((a + b) / 2) * c.scrollWidth - c.clientWidth / 2;
  }, [a, b, largura, lugar.pagina, lugar.linha]);
  const nome = `Linha ${lugar.linha + 1} do original`;
  return (
    <figure className="linha-original">
      <figcaption>{titulo}</figcaption>
      <div ref={caixa} tabIndex={0} role="group" aria-label={`${nome}, rolável`}>
        <div className="recorte" style={{ width: `${largura}%` }}>
          <img src={urlDaLinha(importacao, lugar.pagina, lugar.linha)} alt={nome} />
          <i style={{ left: 0, width: `${a * 100}%` }} />
          <b style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />
          <i style={{ right: 0, width: `${(1 - b) * 100}%` }} />
        </div>
      </div>
    </figure>
  );
}

/** Busca as páginas só quando o usuário abre. */
export function VerOriginal({ importacao }: { importacao: number }) {
  const [aberto, setAberto] = useState(false);
  const [paginas, setPaginas] = useState<Paginas | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto || paginas) return;
    setErro(null);
    lerImportacao(importacao).then((i) => setPaginas(i.paginas), (e: Error) => setErro(e.message));
  }, [aberto, paginas, importacao]);

  return (
    <details className="painel" onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary>Ver original</summary>
      {erro ? <p className="erro" role="alert">{erro}</p>
        : !paginas ? <p role="status">Abrindo…</p>
          : paginas.some((p) => p.tipo === "imagem")
            ? <Original importacao={importacao} paginas={paginas} />
            : <p>O original é um arquivo MusicXML: {paginas.map((p) => p.nome).join(", ")}.</p>}
    </details>
  );
}
