import type { Aviso } from "../musica/importar";
import type { Evento } from "../musica/tipos";

export interface Pendente {
  c: number;
  eventos: Evento[];
  mensagens: string[];
}

/** Lista do que a importação não tem certeza. */
export function Conferencia({ avisos, pendentes, atual, aoIr, aoConferir }: {
  avisos: Aviso[]; pendentes: Pendente[]; atual: number;
  aoIr: (c: number) => void; aoConferir: (eventos: Evento[]) => void;
}) {
  const gerais = avisos.filter((a) => a.compasso === null);
  return (
    <section className="painel conferencia" aria-labelledby="titulo-conferencia">
      <h2 id="titulo-conferencia">
        {pendentes.length === 0 ? "Compare com o original e salve"
          : pendentes.length === 1 ? "1 compasso para conferir"
            : `${pendentes.length} compassos para conferir`}
      </h2>
      <p className="suave">
        A leitura automática pode errar mesmo onde não há aviso. A partitura só entra na biblioteca
        quando você salvar.
      </p>
      {gerais.length > 0 && <ul>{gerais.map((a, k) => <li key={k}>{a.mensagem}</li>)}</ul>}
      {pendentes.length > 0 && (
        <ol className="pendentes">
          {pendentes.map((p) => (
            <li key={p.c} aria-current={p.c === atual || undefined}>
              <button type="button" className="secundario" onClick={() => aoIr(p.c)}>
                Compasso {p.c + 1}
              </button>
              <span>{p.mensagens.join(" ")}</span>
              <button type="button" className="secundario" aria-label={`Compasso ${p.c + 1} está certo`}
                onClick={() => aoConferir(p.eventos)}>Está certo</button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
