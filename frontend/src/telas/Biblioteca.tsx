import { useCallback, useEffect, useState } from "react";
import {
  ErroApi, type EstadoAcesso, type EstadoImportacao, type ResumoImportacao, type ResumoPartitura,
  listarImportacoes, listarPartituras,
} from "../api";
import { nomeTonalidade } from "../musica/tonalidade";

const ORIGENS = { exemplo: "Exemplo", criada: "Criada", importada: "Importada" };

const SITUACAO: Partial<Record<EstadoImportacao, string>> = {
  na_fila: "Na fila", processando: "Lendo a partitura…", pronta: "Pronta para conferir",
  falhou: "Não foi possível ler",
};

interface Props {
  acesso: EstadoAcesso;
  aoPerderAcesso: () => void;
}

export function Biblioteca({ acesso, aoPerderAcesso }: Props) {
  const [partituras, setPartituras] = useState<ResumoPartitura[] | null>(null);
  const [importacoes, setImportacoes] = useState<ResumoImportacao[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setErro(null);
    listarPartituras().then(setPartituras, (e: Error) => {
      if (e instanceof ErroApi && e.status === 401) aoPerderAcesso();
      else setErro(e.message);
    });
  }, [aoPerderAcesso]);

  useEffect(carregar, [carregar]);

  useEffect(() => {
    let vivo = true;
    let espera = 0;
    const consultar = () => listarImportacoes().then(({ itens }) => {
      if (!vivo) return;
      setImportacoes(itens);
      if (itens.some((i) => i.estado === "na_fila" || i.estado === "processando"))
        espera = window.setTimeout(consultar, 3000);
    }, () => { /* A lista de partituras já mostra a falha de conexão. */ });
    void consultar();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, []);

  return (
    <>
      <div className="cabecalho">
        <h1>Biblioteca</h1>
        <div className="acoes">
          <a className="botao" href="#/importar">Importar foto</a>
          <a className="botao secundario" href="#/nova">Nova partitura</a>
        </div>
      </div>
      {importacoes.length > 0 && (
        <section className="painel" aria-labelledby="titulo-importacoes">
          <h2 id="titulo-importacoes">Importações</h2>
          <ul className="importacoes">
            {importacoes.map((i) => (
              <li key={i.id}>
                <a href={`#/importacao/${i.id}`}>{i.nomes.join(", ")}</a>
                <span className={i.estado === "falhou" ? "erro" : "suave"}>{SITUACAO[i.estado]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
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
