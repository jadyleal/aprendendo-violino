import { useCallback, useEffect, useMemo, useState } from "react";
import { ErroApi, type Historico, type Sessao, listarSessoes } from "../api";
import { temWebGL } from "../galaxia/vista";
import { Vitrine } from "../universo/Vitrine";
import { useCenario } from "../universo/cenario";
import { diaDe, duracaoTreino, resumir } from "../treino/historico";

export function Progresso({ aoPerderAcesso }: { aoPerderAcesso: () => void }) {
  const [historico, setHistorico] = useState<Historico | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setErro(null);
    listarSessoes().then(setHistorico, (e: Error) => {
      if (e instanceof ErroApi && e.status === 401) aoPerderAcesso();
      else setErro(e.message);
    });
  }, [aoPerderAcesso]);
  useEffect(carregar, [carregar]);

  const resumo = useMemo(() => historico && resumir(historico.sessoes, new Date()), [historico]);

  const maior = Math.max(60, ...(resumo?.dias ?? []).map((d) => d.segundos));
  useCenario(resumo && { tipo: "cristais", dias: resumo.dias.map((d) => d.segundos / maior) });

  if (erro)
    return (
      <div className="aviso" role="alert">
        <p>{erro}</p>
        <button type="button" onClick={carregar}>Tentar de novo</button>
      </div>
    );
  if (!historico || !resumo) return <p role="status">Carregando o histórico…</p>;
  return (
    <>
      <h1>Progresso</h1>
      <p className="suave">
        Aqui fica o tempo de treino. Acertos e afinação aparecem ao fim de cada gravação. Só
        a melhor gravação de cada <a href="#/metodo">lição do método</a> fica guardada.
      </p>
      {historico.total_sessoes === 0 ? (
        <p>Nenhum treino ainda. <a href="#/">Escolha uma música</a> e clique em Treinar.</p>
      ) : (
        <>
          <section className="semana-3d" aria-labelledby="titulo-semana">
            <h2 id="titulo-semana">Últimos 7 dias</h2>
            <dl className="numeros">
              <div><dt>Tempo na semana</dt><dd>{duracaoTreino(resumo.semana)}</dd></div>
              <div><dt>Dias com treino</dt><dd>{resumo.diasAtivos} de 7</dd></div>
              <div><dt>Tempo total</dt><dd>{duracaoTreino(historico.total_segundos)}</dd></div>
            </dl>
            {temWebGL() && <Vitrine className="cristais" />}
            <ul className={temWebGL() ? "dias" : "semana"}>
              {resumo.dias.map((d) => (
                <li key={d.dia}>
                  <span>{d.nome}</span>
                  {!temWebGL() && <i style={{ width: `${(d.segundos / maior) * 100}%` }} />}
                  <strong>{d.segundos ? duracaoTreino(d.segundos) : "—"}</strong>
                </li>
              ))}
            </ul>
          </section>
          <section className="treinos-por-dia" aria-labelledby="titulo-treinos">
            <h2 id="titulo-treinos">Treinos</h2>
            {resumo.porDia.map(({ dia, sessoes }) => (
              <div key={dia} className="painel dia-de-treino">
                <h3>{dia}</h3>
                <ul className="treinos">{sessoes.map((s) => <Linha key={s.id} sessao={s} />)}</ul>
              </div>
            ))}
            {historico.total_sessoes > historico.sessoes.length && (
              <p className="suave">Mostrando os {historico.sessoes.length} treinos mais recentes.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}

function Linha({ sessao: s }: { sessao: Sessao }) {
  const detalhes = [
    new Date(s.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    duracaoTreino(s.segundos), s.modo === "passo" ? "passo a passo" : `${s.velocidade}% da velocidade`,
    s.trecho && (s.trecho.de === s.trecho.ate ? `compasso ${s.trecho.de + 1}`
      : `compassos ${s.trecho.de + 1} a ${s.trecho.ate + 1}`),
  ].filter(Boolean);
  return (
    <li title={diaDe(new Date(s.inicio))}>
      {s.partitura === null ? <span>{s.titulo} (excluída)</span>
        : <a href={`#/partitura/${s.partitura}`}>{s.titulo}</a>}
      <span className="suave">{detalhes.join(" · ")}</span>
    </li>
  );
}
