import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ErroApi, type EstadoAcesso, type EstadoImportacao, type ResumoImportacao, type ResumoPartitura,
  favoritar, listarImportacoes, listarPartituras,
} from "../api";
import { CopiaSeguranca } from "../componentes/CopiaSeguranca";
import { excluirMusica } from "../exclusao";
import { nomeTonalidade } from "../musica/tonalidade";
import { duracaoTreino } from "../treino/historico";

const ORIGENS = { exemplo: "Exemplo", criada: "Criada", importada: "Importada" };

const SITUACAO: Partial<Record<EstadoImportacao, string>> = {
  na_fila: "Na fila", processando: "Lendo a partitura…", pronta: "Pronta para conferir",
  falhou: "Não foi possível ler",
};

type Ordem = "titulo" | "recentes" | "novas";

/** Ignora maiúsculas e acentos: "musica" encontra "Música". */
const simplificar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

interface Props {
  acesso: EstadoAcesso;
  aoPerderAcesso: () => void;
}

export function Biblioteca({ acesso, aoPerderAcesso }: Props) {
  const [partituras, setPartituras] = useState<ResumoPartitura[] | null>(null);
  const [importacoes, setImportacoes] = useState<ResumoImportacao[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<{ texto: string; erro?: boolean } | null>(null);
  const cabecalho = useRef<HTMLHeadingElement>(null);
  /** Muda para consultar as importações de novo. */
  const [versao, setVersao] = useState(0);

  const [busca, setBusca] = useState("");
  const [soFavoritas, setSoFavoritas] = useState(false);
  const [ordem, setOrdem] = useState<Ordem>("titulo");

  const visiveis = useMemo(() => {
    const termo = simplificar(busca.trim());
    const lista = (partituras ?? []).filter((p) => (!soFavoritas || p.favorita)
      && simplificar(`${p.titulo} ${p.compositor ?? ""}`).includes(termo));
    // A lista já vem por título.
    if (ordem === "novas") lista.sort((a, b) => b.id - a.id);
    if (ordem === "recentes")
      lista.sort((a, b) => (b.ultimo_treino ?? "").localeCompare(a.ultimo_treino ?? ""));
    return lista;
  }, [partituras, busca, soFavoritas, ordem]);
  const ultima = useMemo(() => (partituras ?? []).filter((p) => p.ultimo_treino)
    .reduce<ResumoPartitura | null>((a, b) => (a && a.ultimo_treino! >= b.ultimo_treino! ? a : b), null),
  [partituras]);

  function mudarFavorita(p: ResumoPartitura) {
    const marcar = (favorita: boolean) => setPartituras((lista) =>
      lista?.map((x) => (x.id === p.id ? { ...x, favorita } : x)) ?? null);
    marcar(!p.favorita);
    favoritar(p.id, !p.favorita).catch((e: Error) => {
      marcar(p.favorita);
      setErro(e.message);
    });
  }

  async function excluir(p: ResumoPartitura) {
    setMensagem(null);
    try {
      if (!(await excluirMusica({ ...p, importada: p.origem === "importada" }))) return;
      setPartituras((lista) => lista?.filter((x) => x.id !== p.id) ?? null);
      setMensagem({ texto: `“${p.titulo}” foi excluída.` });
      // O botão usado sumiu: sem isto, o teclado voltaria ao começo da página.
      cabecalho.current?.focus();
    } catch (e) {
      setMensagem({ texto: `Não foi possível excluir “${p.titulo}”. ${(e as Error).message}`, erro: true });
    }
  }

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
  }, [versao]);

  return (
    <>
      <div className="cabecalho">
        <h1 ref={cabecalho} tabIndex={-1}>Biblioteca</h1>
        <div className="acoes">
          <a className="botao" href="#/importar">Importar foto</a>
          <a className="botao secundario" href="#/nova">Nova partitura</a>
        </div>
      </div>
      <p role="status" className={mensagem?.erro ? "erro" : ""}>{mensagem?.texto}</p>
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
        <>
          {ultima && (
            <a className="continuar" href={`#/partitura/${ultima.id}/treinar`}>
              <span>Continuar treinando</span>
              <strong>{ultima.titulo}</strong>
              <span>
                {ultima.retomar_compasso ? `Do compasso ${ultima.retomar_compasso + 1}` : "Do começo"}
              </span>
            </a>
          )}
          <div className="filtros">
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por título ou compositor" aria-label="Buscar por título ou compositor" />
            <button type="button" className="secundario" aria-pressed={soFavoritas}
              onClick={() => setSoFavoritas(!soFavoritas)}>★ Favoritas</button>
            <select value={ordem} aria-label="Ordenar" onChange={(e) => setOrdem(e.target.value as Ordem)}>
              <option value="titulo">Por título</option>
              <option value="recentes">Treinadas há pouco</option>
              <option value="novas">Adicionadas há pouco</option>
            </select>
          </div>
          {visiveis.length === 0 ? (
            <p>{soFavoritas && !busca.trim()
              ? "Nenhuma favorita ainda. Toque na estrela de uma música." : "Nenhuma música encontrada."}</p>
          ) : (
            <ul className="partituras">
              {visiveis.map((p) => <Cartao key={p.id} partitura={p} aoFavoritar={mudarFavorita}
                aoExcluir={excluir} />)}
            </ul>
          )}
        </>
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
      {acesso.pin && partituras && <CopiaSeguranca musicas={partituras.length} aoRestaurar={() => {
        carregar();
        setVersao((v) => v + 1);
      }} />}
    </>
  );
}

function Cartao({ partitura: p, aoFavoritar, aoExcluir }: {
  partitura: ResumoPartitura; aoFavoritar: (p: ResumoPartitura) => void;
  aoExcluir: (p: ResumoPartitura) => void;
}) {
  const detalhes = [
    p.tonalidade_quintas !== null && p.tonalidade_modo !== null &&
      nomeTonalidade(p.tom ?? p.tonalidade_quintas, p.tonalidade_modo),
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
      {p.segundos_treinados > 0 &&
        <p>Treino: {duracaoTreino(p.segundos_treinados)}</p>}
      <div className="rodape">
        <span className="origem">{ORIGENS[p.origem]}</span>
        <button type="button" className="excluir" aria-label={`Excluir ${p.titulo}`}
          onClick={() => aoExcluir(p)}>Excluir</button>
      </div>
      <button type="button" className="estrela" aria-pressed={p.favorita}
        aria-label={`Favoritar ${p.titulo}`} onClick={() => aoFavoritar(p)}>
        {p.favorita ? "★" : "☆"}
      </button>
    </li>
  );
}
