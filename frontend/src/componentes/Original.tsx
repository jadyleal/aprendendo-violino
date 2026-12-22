import { useCallback, useEffect, useRef, useState } from "react";
import { type Importacao, lerImportacao, urlDaLinha, urlDaPagina } from "../api";
import type { Lugar } from "../musica/importar";

type Paginas = Importacao["paginas"];

/** Imagens enviadas pelo usuário, guardadas sem alteração. */
export function Original({ importacao, paginas }: { importacao: number; paginas: Paginas }) {
  const [ampliado, setAmpliado] = useState(false);
  const imagens = paginas.flatMap((p, k) => (p.tipo === "imagem" ? [{ ...p, k }] : []));
  if (!imagens.length) return null;
  return (
    <section className="original" aria-label="Original">
      <div className="cabecalho">
        <h2>Original</h2>
        <button type="button" className="secundario" aria-pressed={ampliado}
          onClick={() => setAmpliado(!ampliado)}>Ampliar</button>
      </div>
      <div className={ampliado ? "folhas ampliado" : "folhas"} tabIndex={0} role="group"
        aria-label="Páginas do original">
        {imagens.map((p) => (
          <figure key={p.k}>
            <img src={urlDaPagina(importacao, p.k)} alt={`Original: ${p.nome}`} />
            {p.erro && <figcaption className="erro">{p.erro}</figcaption>}
          </figure>
        ))}
      </div>
    </section>
  );
}

/** A linha da foto em que está o compasso escolhido, ampliada. */
export function LinhaDoOriginal({ importacao, lugar }: { importacao: number; lugar: Lugar }) {
  const caixa = useRef<HTMLDivElement>(null);
  const centralizar = useCallback(() => {
    const c = caixa.current;
    if (c) c.scrollLeft = lugar.fracao * c.scrollWidth - c.clientWidth / 2;
  }, [lugar.fracao]);
  useEffect(centralizar, [centralizar]);
  const nome = `Linha ${lugar.linha + 1} do original`;
  return (
    <figure className="linha-original">
      <figcaption>{nome}</figcaption>
      <div ref={caixa} tabIndex={0} role="group" aria-label={`${nome}, rolável`}>
        <img src={urlDaLinha(importacao, lugar.pagina, lugar.linha)} alt={nome} onLoad={centralizar} />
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
