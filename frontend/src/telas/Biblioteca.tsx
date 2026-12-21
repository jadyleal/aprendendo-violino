import { useCallback, useEffect, useState } from "react";
import { ErroApi, type EstadoAcesso, listarPartituras, type ResumoPartitura } from "../api";
import { nomeTonalidade } from "../musica/tonalidade";

const ORIGENS = { exemplo: "Exemplo", criada: "Criada", importada: "Importada" };

interface Props {
  acesso: EstadoAcesso;
  aoPerderAcesso: () => void;
}

export function Biblioteca({ acesso, aoPerderAcesso }: Props) {
  const [partituras, setPartituras] = useState<ResumoPartitura[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setErro(null);
    listarPartituras().then(setPartituras, (e: Error) => {
      if (e instanceof ErroApi && e.status === 401) aoPerderAcesso();
      else setErro(e.message);
    });
  }, [aoPerderAcesso]);

  useEffect(carregar, [carregar]);

  return (
    <>
      <div className="cabecalho">
        <h1>Biblioteca</h1>
        <a className="botao" href="#/nova">Nova partitura</a>
      </div>
      {erro ? (
        <div className="aviso" role="alert">
          <p>{erro}</p>
          <button type="button" onClick={carregar}>Tentar de novo</button>
        </div>
      ) : !partituras ? (
        <p role="status">Carregando partituras…</p>
      ) : partituras.length === 0 ? (
        <p>Nenhuma partitura salva.</p>
      ) : (
        <ul className="partituras">
          {partituras.map((p) => <Cartao key={p.id} partitura={p} />)}
        </ul>
      )}
      {acesso.pin && (
        <section className="celular" aria-labelledby="titulo-celular">
          <h2 id="titulo-celular">Abrir no celular</h2>
          {acesso.endereco_celular ? (
            <>
              <p>Com o celular na mesma rede deste computador, abra o endereço e digite o PIN.</p>
              <dl>
                <div><dt>Endereço</dt><dd>{acesso.endereco_celular}</dd></div>
                <div><dt>PIN</dt><dd>{acesso.pin}</dd></div>
              </dl>
            </>
          ) : (
            <p>Rede local não encontrada. Conecte o computador e reinicie a aplicação.</p>
          )}
        </section>
      )}
    </>
  );
}

function Cartao({ partitura: p }: { partitura: ResumoPartitura }) {
  const detalhes = [
    p.tonalidade_quintas !== null && p.tonalidade_modo !== null &&
      nomeTonalidade(p.tonalidade_quintas, p.tonalidade_modo),
    p.formula_compasso,
    p.bpm !== null && `${p.bpm} BPM`,
    `${p.compassos} ${p.compassos === 1 ? "compasso" : "compassos"}`,
    `${p.notas} ${p.notas === 1 ? "nota" : "notas"}`,
  ].filter(Boolean);
  return (
    <li>
      <h2><a href={`#/partitura/${p.id}`}>{p.titulo}</a></h2>
      {p.compositor && <p>{p.compositor}</p>}
      <p className="detalhes">{detalhes.join(" · ")}</p>
      <span className="origem">{ORIGENS[p.origem]}</span>
    </li>
  );
}
