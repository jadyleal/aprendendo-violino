import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ErroApi, type EstadoAcesso, type EstadoImportacao, type ResumoImportacao, type ResumoPartitura,
  favoritar, listarImportacoes, listarPartituras,
} from "../api";
import { CopiaSeguranca } from "../componentes/CopiaSeguranca";
import { MapaGalaxia } from "../galaxia/MapaGalaxia";
import { guardarVista, lerVista, temWebGL } from "../galaxia/vista";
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
  const [galaxia, setGalaxia] = useState(() => temWebGL() && lerVista());
  const [escolhidaId, setEscolhidaId] = useState<number | null>(null);
  /** Gaveta com importações, celular e cópia de segurança. */
  const [base, setBase] = useState(false);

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

  const naGalaxia = galaxia && !erro && !!partituras?.length;
  const escolhida = visiveis.find((p) => p.id === escolhidaId) ?? null;
  const mudarVista = (v: boolean) => {
    setGalaxia(v);
    guardarVista(v);
  };
  const semSuporte = useCallback(() => setGalaxia(false), []);
  useEffect(() => {
    if (!naGalaxia) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setBase(false);
      setEscolhidaId(null);
    };
    addEventListener("keydown", aoTeclar);
    return () => removeEventListener("keydown", aoTeclar);
  }, [naGalaxia]);

  const continuar = ultima && (
    <a className="continuar" href={`#/partitura/${ultima.id}/treinar`}>
      <span>Continuar treinando</span>
      <strong>{ultima.titulo}</strong>
      <span>
        {ultima.retomar_compasso ? `Do compasso ${ultima.retomar_compasso + 1}` : "Do começo"}
      </span>
    </a>
  );
  const filtros = (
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
      {(galaxia || temWebGL()) && (
        <button type="button" className="secundario" onClick={() => mudarVista(!galaxia)}>
          {galaxia ? "☰ Lista" : "Ver galáxia"}
        </button>
      )}
    </div>
  );
  const vazio = soFavoritas && !busca.trim()
    ? "Nenhuma favorita ainda. Toque na estrela de uma música." : "Nenhuma música encontrada.";
  const aConferir = importacoes.filter((i) => i.estado === "pronta" || i.estado === "falhou").length;
  const listaImportacoes = importacoes.length > 0 && (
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
  );
  const computador = (
    <>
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
              {acesso.seguro && (
                <p className="suave">Para gravar pelo celular, abra uma música nele e toque em Gravar: ele mostra o passo a passo.</p>
              )}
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

  if (naGalaxia)
    return (
      <div className="galaxia">
        <MapaGalaxia todas={partituras} visiveis={visiveis} escolhida={escolhida?.id ?? null}
          aoEscolher={setEscolhidaId} aoFalhar={semSuporte} />
        <div className="comando">
          <h1 ref={cabecalho} tabIndex={-1}>Biblioteca</h1>
          {filtros}
          {(acesso.pin || importacoes.length > 0) && (
            <button type="button" className="secundario" aria-expanded={base} aria-controls="gaveta-base"
              onClick={() => setBase(!base)}>
              Base{aConferir > 0 && <b className="aviso-base">{aConferir}<span className="so-leitor"> a conferir</span></b>}
            </button>
          )}
        </div>
        <p role="status" className={`recado${mensagem?.erro ? " erro" : ""}`}>{mensagem?.texto}</p>
        {visiveis.length === 0 && <p className="recado">{vazio}</p>}
        {!escolhida && (
          <div className="partida">
            {continuar}
            <p className="suave">
              Arraste para girar; aproxime com a roda do mouse ou dois dedos. Cor: tom · tamanho: compassos · brilho: treino · anel: favorita
            </p>
          </div>
        )}
        {escolhida && (
          <Ficha key={escolhida.id} partitura={escolhida} aoFavoritar={mudarFavorita} aoExcluir={excluir}
            aoFechar={() => setEscolhidaId(null)} />
        )}
        <aside id="gaveta-base" className={`gaveta${base ? " aberta" : ""}`} aria-label="Base" inert={!base}>
          <div className="cabecalho">
            <h2>Base</h2>
            <button type="button" className="secundario" onClick={() => setBase(false)}>Fechar</button>
          </div>
          {listaImportacoes}
          {computador}
        </aside>
      </div>
    );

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
      {listaImportacoes}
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
          {continuar}
          {filtros}
          {visiveis.length === 0 ? (
            <p>{vazio}</p>
          ) : (
            <ul className="partituras">
              {visiveis.map((p) => <Cartao key={p.id} partitura={p} aoFavoritar={mudarFavorita}
                aoExcluir={excluir} />)}
            </ul>
          )}
        </>
      )}
      {computador}
    </>
  );
}

function descrever(p: ResumoPartitura): string {
  return [
    p.tonalidade_quintas !== null && p.tonalidade_modo !== null &&
      nomeTonalidade(p.tom ?? p.tonalidade_quintas, p.tonalidade_modo),
    p.formula_compasso,
    p.bpm !== null && `${p.bpm} BPM`,
    `${p.compassos} ${p.compassos === 1 ? "compasso" : "compassos"}`,
    `${p.notas} ${p.notas === 1 ? "nota" : "notas"}`,
  ].filter(Boolean).join(" · ");
}

/** Detalhes do planeta escolhido. */
function Ficha({ partitura: p, aoFavoritar, aoExcluir, aoFechar }: {
  partitura: ResumoPartitura; aoFavoritar: (p: ResumoPartitura) => void;
  aoExcluir: (p: ResumoPartitura) => void; aoFechar: () => void;
}) {
  const treinar = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const antes = document.activeElement;
    treinar.current?.focus({ preventScroll: true });
    return () => {
      // Fechou sem escolher outra coisa: o teclado volta ao planeta.
      if (antes instanceof HTMLElement && antes.isConnected && document.activeElement === document.body)
        antes.focus({ preventScroll: true });
    };
  }, []);
  return (
    <section className="ficha" aria-labelledby="titulo-ficha">
      <h2 id="titulo-ficha">{p.titulo}</h2>
      {p.compositor && <p className="suave">{p.compositor}</p>}
      <p>{descrever(p)}</p>
      <p>{p.segundos_treinados > 0 ? `Treino: ${duracaoTreino(p.segundos_treinados)}` : "Ainda não treinada."}</p>
      <div className="acoes">
        <a ref={treinar} className="botao" href={`#/partitura/${p.id}/treinar`}>▶ Treinar</a>
        <a className="botao secundario" href={`#/partitura/${p.id}`}>Abrir partitura</a>
      </div>
      <div className="acoes">
        <button type="button" className="secundario" aria-pressed={p.favorita}
          onClick={() => aoFavoritar(p)}>{p.favorita ? "★ Favorita" : "☆ Favoritar"}</button>
        <button type="button" className="perigo" onClick={() => aoExcluir(p)}>Excluir</button>
        <button type="button" className="secundario" onClick={aoFechar}>Voltar</button>
      </div>
    </section>
  );
}

function Cartao({ partitura: p, aoFavoritar, aoExcluir }: {
  partitura: ResumoPartitura; aoFavoritar: (p: ResumoPartitura) => void;
  aoExcluir: (p: ResumoPartitura) => void;
}) {
  return (
    <li>
      <h2><a href={`#/partitura/${p.id}`}>{p.titulo}</a></h2>
      {p.compositor && <p>{p.compositor}</p>}
      <p className="detalhes">{descrever(p)}</p>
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
