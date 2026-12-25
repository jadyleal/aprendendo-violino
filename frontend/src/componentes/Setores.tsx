import type { Aviso } from "../musica/importar";
import type { Evento } from "../musica/tipos";

export interface Pendente {
  c: number;
  eventos: Evento[];
  mensagens: string[];
}

export type Situacao = "duvida" | "conferido" | "livre";

export interface SetorNaTela {
  id: number;
  /** Compassos do setor na partitura de agora. */
  compassos: number[];
  situacao: Situacao;
  /** Linha da foto, a partir de 1. */
  linha: number | null;
  pagina: number | null;
}

const DESCRICAO: Record<Situacao, string> = {
  duvida: "tem dúvida", conferido: "conferido", livre: "sem dúvida",
};
const SINAL: Record<Situacao, string> = { duvida: "!", conferido: "✓", livre: "" };

export const nomeDosCompassos = (compassos: number[]) => (compassos.length === 1
  ? `compasso ${compassos[0]! + 1}`
  : `compassos ${compassos[0]! + 1} a ${compassos.at(-1)! + 1}`);

/** Conferência guiada: um trecho da foto de cada vez. */
export function Setores({
  setores, atual, avisos, pendentes, compasso, variasPaginas, aoIr, aoIrAoCompasso, aoConferir, aoAprovar,
}: {
  setores: SetorNaTela[]; atual: number; avisos: Aviso[]; pendentes: Pendente[]; compasso: number;
  variasPaginas: boolean;
  aoIr: (setor: SetorNaTela) => void; aoIrAoCompasso: (c: number) => void;
  aoConferir: (eventos: Evento[]) => void;
  /** Marca o setor como certo e abre o próximo indicado. */
  aoAprovar: (setor: SetorNaTela, proximo: SetorNaTela | null) => void;
}) {
  const gerais = avisos.filter((a) => a.compasso === null);
  const k = Math.max(0, setores.findIndex((s) => s.id === atual));
  const setor = setores[k]!;
  const daqui = pendentes.filter((p) => setor.compassos.includes(p.c));
  const comDuvida = setores.filter((s) => s.situacao === "duvida").length;
  // Depois do último, volta ao começo: pode ter ficado um para trás.
  const emOrdem = [...setores.slice(k + 1), ...setores.slice(0, k)];
  const proximoComDuvida = emOrdem.find((s) => s.situacao === "duvida") ?? null;
  const lugar = [
    variasPaginas && setor.pagina !== null && `página ${setor.pagina}`,
    setor.linha !== null && `linha ${setor.linha} da foto`,
    nomeDosCompassos(setor.compassos),
  ].filter(Boolean).join(", ");
  return (
    <section className="painel conferencia" aria-labelledby="titulo-conferencia">
      <h2 id="titulo-conferencia">
        {comDuvida === 0 ? "Nenhum setor com dúvida"
          : comDuvida === 1 ? "1 setor com dúvida" : `${comDuvida} setores com dúvida`}
      </h2>
      <ol className="setores" aria-label="Setores">
        {setores.map((s, n) => (
          <li key={s.id}>
            <button type="button" className={`secundario ${s.situacao}`}
              aria-current={s === setor ? "step" : undefined}
              aria-label={`Setor ${n + 1}, ${DESCRICAO[s.situacao]}`}
              onClick={() => aoIr(s)}>
              {n + 1}<span aria-hidden="true">{SINAL[s.situacao]}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="setor-atual" aria-live="polite">
        <h3>Setor {k + 1} de {setores.length}: {lugar}</h3>
        {daqui.length > 0 ? (
          <ol className="pendentes">
            {daqui.map((p) => (
              <li key={p.c} aria-current={p.c === compasso || undefined}>
                <button type="button" className="secundario" onClick={() => aoIrAoCompasso(p.c)}>
                  Compasso {p.c + 1}
                </button>
                <span>{p.mensagens.join(" ")}</span>
                <button type="button" className="secundario" aria-label={`Compasso ${p.c + 1} está certo`}
                  onClick={() => aoConferir(p.eventos)}>Está certo</button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="suave">
            {setor.situacao === "conferido" ? "Você já conferiu este setor."
              : "Nenhuma dúvida aqui, mas a leitura automática pode errar mesmo sem aviso."}
          </p>
        )}
      </div>
      <div className="acoes">
        <button type="button" onClick={() => aoAprovar(setor, proximoComDuvida)}>
          {proximoComDuvida ? "Setor certo, ir ao próximo com dúvida" : "Setor certo"}
        </button>
        <button type="button" className="secundario" disabled={k === 0}
          onClick={() => aoIr(setores[k - 1]!)}>← Setor anterior</button>
        <button type="button" className="secundario" disabled={k === setores.length - 1}
          onClick={() => aoIr(setores[k + 1]!)}>Setor seguinte →</button>
      </div>
      <p className="suave">
        A partitura só entra na biblioteca quando você clicar em Salvar na biblioteca.
      </p>
      {gerais.length > 0 && (
        <details>
          <summary>Avisos sobre a música toda ({gerais.length})</summary>
          <ul>{gerais.map((a, n) => <li key={n}>{a.mensagem}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
