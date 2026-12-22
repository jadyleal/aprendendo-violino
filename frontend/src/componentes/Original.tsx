import { useEffect, useState } from "react";
import { type Importacao, lerImportacao, urlDaPagina } from "../api";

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
