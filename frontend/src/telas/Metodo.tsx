import { type ChangeEvent, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Acesso } from "../acesso";
import {
  type AndamentoLicao, ErroApi, criarMusicaDaLicao, enviarLivro, importarDaLicao, marcarLicao, urlDoLivro, verMetodo,
} from "../api";
import { temWebGL } from "../galaxia/vista";
import { type Andamentos, feitasEm, planejarHoje, progressoDe, vizinhas } from "../metodo/andamento";
import { LICOES, type Licao, NIVEIS, type Nivel, type Recorte, acharLicao, licoesDe } from "../metodo/niveis";
import { musicaDe } from "../metodo/repertorio";
import { irPara } from "../rota";
import { duracaoTreino } from "../treino/historico";
import { Vitrine } from "../universo/Vitrine";
import { LUGARES_NA_VOLUTA, useCenario } from "../universo/cenario";

interface Estado { livro: boolean; andamentos: Andamentos }

/** Trilha do método: `sub` é o número do nível, "licao/código" ou nulo. */
export function Metodo({ sub, aoPerderAcesso }: { sub: string | null; aoPerderAcesso: () => void }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(() => {
    setErro(null);
    verMetodo().then(({ livro, licoes }) => setEstado({ livro, andamentos: new Map(licoes.map((l) => [l.id, l])) }),
      (e: Error) => {
        if (e instanceof ErroApi && e.status === 401) aoPerderAcesso();
        else setErro(e.message);
      });
  }, [aoPerderAcesso]);
  useEffect(carregar, [carregar]);
  const mudar = useCallback((x: AndamentoLicao) =>
    setEstado((e) => e && { ...e, andamentos: new Map(e.andamentos).set(x.id, x) }), []);

  if (erro)
    return (
      <div className="aviso" role="alert">
        <p>{erro}</p>
        <button type="button" onClick={carregar}>Tentar de novo</button>
      </div>
    );
  if (!estado) return <p role="status">Abrindo a trilha…</p>;
  const achada = sub?.startsWith("licao/") ? acharLicao(sub.slice(6)) : null;
  if (achada)
    return <TelaLicao key={achada.licao.id} {...achada} livro={estado.livro} andamento={estado.andamentos.get(achada.licao.id)} aoMudar={mudar} />;
  const nivel = NIVEIS.find((n) => String(n.numero) === sub);
  if (nivel) return <TelaNivel nivel={nivel} andamentos={estado.andamentos} />;
  return <Trilha {...estado} aoReceberLivro={carregar} />;
}

function Trilha({ livro, andamentos, aoReceberLivro }: Estado & { aoReceberLivro: () => void }) {
  const hoje = useMemo(() => planejarHoje(andamentos), [andamentos]);
  const atual = hoje.atual?.nivel.numero ?? NIVEIS.length;
  const prontas = NIVEIS.reduce((s, n) => s + feitasEm(n, andamentos), 0);
  useCenario({ tipo: "voluta", niveis: NIVEIS.map((n) => progressoDe(n, andamentos)), atual: atual - 1 });
  return (
    <>
      <div className="cenario-lado">
        <div className="texto-lado">
          <h1>Aprender</h1>
          <p className="chamada">
            Dez níveis, na ordem dos dez volumes do método Suzuki. {prontas
              ? `Você já tem ${prontas} de ${LICOES.length} lições prontas.` : "Comece pelo primeiro e siga no seu ritmo."}
          </p>
          <section className="painel hoje" aria-labelledby="titulo-hoje">
            <h2 id="titulo-hoje">Treino de hoje</h2>
            <ol>
              <li><a href="#/afinador"><strong>Afinar o violino</strong><span>Antes de tudo, as quatro cordas.</span></a></li>
              {hoje.rever && (
                <li>
                  <a href={`#/partitura/${hoje.rever.partitura}/treinar`}>
                    <strong>Rever: {hoje.rever.licao.titulo}</strong><span>É a peça pronta há mais tempo sem treino.</span>
                  </a>
                </li>
              )}
              {hoje.atual ? (
                <li>
                  <a href={`#/metodo/licao/${hoje.atual.licao.id}`}>
                    <strong>{hoje.atual.licao.titulo}</strong><span>Nível {hoje.atual.nivel.numero} · {hoje.atual.licao.aprender}</span>
                  </a>
                </li>
              ) : <li><strong>Todas as lições estão prontas.</strong> Escolha uma peça para tocar para alguém.</li>}
            </ol>
          </section>
          <a className="botao secundario" href="#/teoria">Teoria: ler partitura</a>
        </div>
        {temWebGL() && (
          <Vitrine className="voluta">
            {/* A lista abaixo tem os mesmos destinos, com nome e progresso. */}
            <div aria-hidden="true">
              {NIVEIS.map((n, k) => {
                const { x, y } = LUGARES_NA_VOLUTA[k]!;
                return (
                  <a key={n.numero} href={`#/metodo/${n.numero}`} tabIndex={-1} title={n.nome} className={n.numero === atual ? "atual" : ""}
                    style={{ left: `${50 + 50 * x}%`, top: `${50 - 50 * y}%` }}>{n.numero}</a>
                );
              })}
            </div>
          </Vitrine>
        )}
      </div>
      <h2 className="titulo-niveis">Níveis</h2>
      <ul className="partituras niveis">
        {NIVEIS.map((n) => {
          const [feitas, total] = [feitasEm(n, andamentos), licoesDe(n).length];
          return (
            <li key={n.numero} className={n.numero === atual ? "atual" : ""}>
              <span className="suave">Nível {n.numero}{n.numero === atual && " · você está aqui"}</span>
              <h2><a href={`#/metodo/${n.numero}`}>{n.nome}</a></h2>
              <p>{n.resumo}</p>
              <Barra feitas={feitas} total={total} />
            </li>
          );
        })}
      </ul>
      {!livro && <SeuLivro aoReceber={aoReceberLivro} />}
      <p className="suave">
        O método foi pensado para ser estudado com um professor. O aplicativo ajuda com as notas e o ritmo, mas
        não vê a postura nem o arco. Os níveis ficam todos abertos: a ordem é uma sugestão.
      </p>
    </>
  );
}

function Barra({ feitas, total }: { feitas: number; total: number }) {
  return (
    <div className="barra">
      <i aria-hidden="true"><b style={{ width: `${(100 * feitas) / total}%` }} /></i>
      <span>{feitas} de {total} {total === 1 ? "lição pronta" : "lições prontas"}</span>
    </div>
  );
}

function SeuLivro({ aoReceber }: { aoReceber: () => void }) {
  // Só o computador recebe o PIN: é assim que a página sabe onde está.
  const noComputador = !!useContext(Acesso)?.pin;
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function enviar(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setEnviando(true);
    setErro(null);
    try {
      await enviarLivro(arquivo);
      aoReceber();
    } catch (x) {
      setErro((x as Error).message);
      setEnviando(false);
    }
  }
  return (
    <section className="painel" aria-labelledby="titulo-livro">
      <h2 id="titulo-livro">Seu livro</h2>
      <p>
        Com o PDF do método, as páginas aparecem nas lições e as peças podem ir para o treino. Ele fica só neste
        computador.
      </p>
      {noComputador ? (
        <label>
          {enviando ? "Guardando o livro…" : "PDF com os volumes 1 a 10"}
          <input type="file" accept="application/pdf,.pdf" disabled={enviando} onChange={enviar} />
        </label>
      ) : <p className="suave">Adicione o PDF pelo computador.</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </section>
  );
}

const Estrelas = ({ n }: { n: number }) => (
  <span className="estrelas-licao" role="img" aria-label={`${n} de 3 estrelas`}>
    {[1, 2, 3].map((k) => <span key={k} className={k <= n ? "ganha" : ""}>★</span>)}
  </span>
);

function TelaNivel({ nivel, andamentos }: { nivel: Nivel; andamentos: Andamentos }) {
  const progresso = progressoDe(nivel, andamentos);
  useCenario({ tipo: "estrela", brilho: progresso, acesa: progresso === 1 });
  const atual = licoesDe(nivel).find((l) => !andamentos.get(l.id)?.pronta);
  let numero = 0;
  return (
    <>
      <nav className="sob-estrela"><a href="#/metodo">← Todos os níveis</a></nav>
      <h1>Nível {nivel.numero}: {nivel.nome}</h1>
      <p className="suave">{nivel.resumo}</p>
      <Barra feitas={feitasEm(nivel, andamentos)} total={licoesDe(nivel).length} />
      {nivel.grupos.map((g) => (
        <section key={g.nome} className="painel grupo-licoes">
          <h2>{g.nome}</h2>
          <ol>
            {g.licoes.map((l) => {
              const a = andamentos.get(l.id);
              numero++;
              return (
                <li key={l.id} className={`${a?.pronta ? "pronta" : ""}${l === atual ? " atual" : ""}`}>
                  <a href={`#/metodo/licao/${l.id}`}>
                    <i aria-hidden="true">{a?.pronta ? "✓" : numero}</i>
                    <span>
                      <strong>{l.titulo}</strong>
                      <small>{[l.autor, a?.pronta ? "Pronta" : l === atual ? "Próxima" : null].filter(Boolean).join(" · ") || l.aprender}</small>
                    </span>
                    {(l.musica || l.ler) && <Estrelas n={a?.estrelas ?? 0} />}
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}

function TelaLicao({ nivel, licao, livro, andamento: a, aoMudar }: {
  nivel: Nivel; licao: Licao; livro: boolean; andamento: AndamentoLicao | undefined; aoMudar: (a: AndamentoLicao) => void;
}) {
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const { anterior, proxima } = vizinhas(licao.id);
  const temMusica = !!(licao.musica || licao.ler);
  const estrelas = a?.estrelas ?? 0;
  useCenario({ tipo: "estrela", brilho: estrelas / 3, acesa: !!a?.pronta });

  async function fazer(nome: string, pedido: () => Promise<AndamentoLicao>, depois?: (x: AndamentoLicao) => void) {
    setOcupada(nome);
    setErro(null);
    try {
      const x = await pedido();
      aoMudar(x);
      depois?.(x);
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupada(null);
  }
  const abrir = (x: AndamentoLicao) => {
    if (x.partitura !== null) irPara(`/partitura/${x.partitura}/treinar`);
    else if (x.importacao !== null) irPara(`/importacao/${x.importacao}`);
  };

  let principal: ReactNode = null;
  if (a?.partitura != null) principal = <a className="botao" href={`#/partitura/${a.partitura}/treinar`}>Treinar</a>;
  else if (licao.musica)
    principal = (
      <button type="button" disabled={!!ocupada} onClick={() =>
        void fazer("musica", () => criarMusicaDaLicao(licao.id, musicaDe(licao.musica!)), abrir)}>Treinar</button>
    );
  else if (a?.importacao != null) principal = <a className="botao" href={`#/importacao/${a.importacao}`}>Conferir a leitura</a>;
  else if (licao.ler && livro)
    principal = (
      <button type="button" disabled={!!ocupada} onClick={() =>
        void fazer("ler", () => importarDaLicao(licao.id, licao.titulo, licao.ler!), abrir)}>
        {ocupada === "ler" ? "Separando as páginas…" : "Trazer do meu livro"}
      </button>
    );

  return (
    <>
      <nav className="sob-estrela"><a href={`#/metodo/${nivel.numero}`}>← Nível {nivel.numero}: {nivel.nome}</a></nav>
      <div className="licao-tela licao-metodo">
        <article className="painel licao">
          <div>
            <h1>{licao.titulo}</h1>
            {licao.autor && <p className="suave">{licao.autor}</p>}
          </div>
          <p className="aprender">{licao.aprender}</p>
          <ol>{licao.passos.map((x) => <li key={x}>{x}</li>)}</ol>
          {!licao.musica && licao.ler && a?.partitura == null && (
            <p className="suave">
              {!livro ? "Esta peça vem do seu livro. Adicione o PDF na tela dos níveis para treiná-la aqui."
                : a?.importacao != null ? "O aplicativo já leu ou está lendo as páginas. Confira as notas para liberar o treino."
                : "O aplicativo lê as notas nas páginas do seu PDF, neste computador. Depois, você confere antes de treinar."}
            </p>
          )}
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="acoes">
            {principal}
            {a?.pronta !== "medida" && (
              <button type="button" className="secundario" disabled={!!ocupada} onClick={() =>
                void fazer("pronta", () => marcarLicao(licao.id, a?.pronta !== "marcada"))}>
                {a?.pronta === "marcada" ? "Desmarcar" : "Marcar como pronta"}
              </button>
            )}
            {licao.teoria && <a className="botao secundario" href={`#/teoria/${licao.teoria}`}>Ver a teoria</a>}
          </div>
          <div className="situacao-licao" role="status">
            {temMusica && <Estrelas n={estrelas} />}
            <p>
              {a?.pronta === "medida" ? "Pronta, medida pelo microfone." : a?.pronta === "marcada" ? "Pronta, marcada por você."
                : temMusica ? "Grave a música inteira no treino para ganhar estrelas." : "Marque como pronta quando se sentir seguro."}
              {a?.percentual != null && ` Melhor gravação: ${a.percentual}% certas, a ${a.velocidade}% da velocidade.`}
              {!!a?.segundos_treinados && ` Tempo de treino: ${duracaoTreino(a.segundos_treinados)}.`}
            </p>
          </div>
          {temMusica && (
            <details>
              <summary>Como ganhar as estrelas</summary>
              <ul>
                <li>1 estrela: 80% das notas certas, a partir de 75% da velocidade. A lição fica pronta.</li>
                <li>2 estrelas: 80% certas na velocidade normal.</li>
                <li>3 estrelas: 95% certas na velocidade normal.</li>
              </ul>
              <p className="suave">Vale a música inteira, no tom original. O aplicativo mede notas e ritmo, e não som, arco ou postura.</p>
            </details>
          )}
        </article>
        {licao.paginas.length > 0 && (livro ? <PaginasDoLivro paginas={licao.paginas} titulo={licao.titulo} />
          : <p className="painel suave">A página do livro aparece aqui depois que você adiciona o PDF, na tela dos níveis.</p>)}
      </div>
      <nav className="vizinhas" aria-label="Lições vizinhas">
        {anterior && <a href={`#/metodo/licao/${anterior.id}`}>← {anterior.titulo}</a>}
        {proxima && <a href={`#/metodo/licao/${proxima.id}`}>{proxima.titulo} →</a>}
      </nav>
    </>
  );
}

function PaginasDoLivro({ paginas, titulo }: { paginas: Recorte[]; titulo: string }) {
  const [k, setK] = useState(0);
  const [falhou, setFalhou] = useState(false);
  const r = paginas[k]!;
  const ir = (n: number) => {
    setFalhou(false);
    setK(n);
  };
  return (
    <section className="painel folha-do-livro" aria-label="Página do livro">
      <div className="cabecalho">
        <h2>No livro</h2>
        <span className="suave">Página {r.pagina} do PDF{paginas.length > 1 && ` · ${k + 1} de ${paginas.length}`}</span>
      </div>
      {falhou ? <p className="erro" role="alert">Não consegui mostrar esta página.</p> : (
        <a href={urlDoLivro(r)} target="_blank" rel="noreferrer" title="Abrir maior">
          <img key={r.pagina} src={urlDoLivro(r)} alt={`${titulo}, página ${r.pagina} do PDF`} onError={() => setFalhou(true)} />
        </a>
      )}
      {paginas.length > 1 && (
        <div className="acoes">
          <button type="button" className="secundario" disabled={k === 0} onClick={() => ir(k - 1)}>← Anterior</button>
          <button type="button" className="secundario" disabled={k === paginas.length - 1} onClick={() => ir(k + 1)}>Próxima →</button>
        </div>
      )}
    </section>
  );
}

/** Aparece no resultado da gravação quando a música é de uma lição. */
export function LicaoNoResultado({ andamento: a, inteira, transposta }: {
  andamento: AndamentoLicao; inteira: boolean; transposta: boolean;
}) {
  const titulo = acharLicao(a.id)?.licao.titulo;
  if (!titulo) return null;
  return (
    <div className="licao-no-resultado">
      <p><strong>Lição do método</strong> <Estrelas n={a.estrelas} /></p>
      <p className="suave">
        {transposta ? "Em outro tom, a gravação não conta para a lição."
          : !inteira ? "Para contar na lição, grave a música inteira, com pelo menos 90% das notas avaliadas."
          : a.percentual !== null ? `Melhor gravação: ${a.percentual}% certas, a ${a.velocidade}% da velocidade.`
          : "Com 80% certas, a partir de 75% da velocidade, você ganha a primeira estrela."}
      </p>
      <a href={`#/metodo/licao/${a.id}`}>Voltar à lição</a>
    </div>
  );
}
