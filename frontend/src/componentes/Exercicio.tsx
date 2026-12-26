import { type ReactNode, useState } from "react";
import { type TipoExercicio, criarQuestao } from "../musica/exercicios";
import { Pauta } from "./Pauta";

const NENHUMA_DIGITACAO: never[] = [];
const INICIO = { c: 0, i: 0 };

export function Exercicio({ tipo, aoResponder, children }: {
  tipo: TipoExercicio; aoResponder?: (certa: boolean) => void;
  /** Entre o título e a pergunta. */
  children?: ReactNode;
}) {
  const [questao, setQuestao] = useState(() => criarQuestao(tipo));
  const [resposta, setResposta] = useState<number | null>(null);
  const [placar, setPlacar] = useState({ certas: 0, total: 0 });
  const acertou = resposta === questao.certa;

  function responder(k: number) {
    if (resposta !== null) return;
    setResposta(k);
    aoResponder?.(k === questao.certa);
    setPlacar((p) => ({ certas: p.certas + (k === questao.certa ? 1 : 0), total: p.total + 1 }));
  }

  return (
    <section className="painel exercicio" aria-labelledby="titulo-exercicio">
      <div className="cabecalho">
        <h2 id="titulo-exercicio">Exercício</h2>
        {placar.total > 0 && <span className="suave">{placar.certas} de {placar.total} certas</span>}
      </div>
      {children}
      <p>{questao.pergunta}</p>
      <Pauta conteudo={questao.conteudo} digitacoes={NENHUMA_DIGITACAO} selecao={INICIO}
        aoSelecionar={() => undefined} rotulo="Pauta da pergunta" />
      <div className="opcoes">
        {questao.opcoes.map((o, k) => {
          const estado = resposta === null ? "" : k === questao.certa ? " certa" : k === resposta ? " errada" : "";
          return (
            <button key={o} type="button" className={`secundario${estado}`}
              aria-disabled={resposta !== null} onClick={() => responder(k)}>
              {estado === " certa" ? "✓ " : estado === " errada" ? "✗ " : ""}{o}
            </button>
          );
        })}
      </div>
      <div className="resultado" role="status">
        {resposta !== null && (
          <p><strong className={acertou ? "" : "erro"}>{acertou ? "Certo!" : "Ainda não."}</strong> {questao.explicacao}</p>
        )}
      </div>
      <div className="acoes">
        <button type="button" disabled={resposta === null} onClick={() => {
          setQuestao(criarQuestao(tipo, questao));
          setResposta(null);
        }}>Próxima pergunta</button>
      </div>
    </section>
  );
}
