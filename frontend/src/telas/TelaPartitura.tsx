import { type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { ErroApi, escolherTom, lerPartitura, salvarPartitura } from "../api";
import { CampoNumero } from "../componentes/CampoNumero";
import { CampoTom } from "../componentes/CampoTom";
import { CampoTonalidade } from "../componentes/CampoTonalidade";
import { IconeFigura } from "../componentes/IconeFigura";
import { MenuNota } from "../componentes/MenuNota";
import { type Marca, VerOriginal } from "../componentes/Original";
import { COR_CORDA, Pauta } from "../componentes/Pauta";
import { type Pendente, type SetorNaTela, Setores, nomeDosCompassos } from "../componentes/Setores";
import { excluirMusica } from "../exclusao";
import { useMidia } from "../midia";
import { type Acao, type Posicao, acaoDaTecla, explicarAcidente, iniciar, reduzir } from "../editor/estado";
import { LETRAS, NOME_LETRA, nomeAltura } from "../musica/alturas";
import {
  CORDAS, type NotaDigitada, candidatos, descreverDigitacao, digitar, mesmaDigitacao,
} from "../musica/digitacao";
import { definirTonalidade } from "../musica/edicao";
import type { Aviso, Lugar } from "../musica/importar";
import { type Setor, compassosPorSetor } from "../musica/setores";
import { explicar } from "../musica/teoria";
import { FIGURAS, NOME_FIGURA, ehQuialtera, nomeDuracao } from "../musica/tempo";
import type { Conteudo, Evento, Modo, Partitura } from "../musica/tipos";
import { nomeTonalidade } from "../musica/tonalidade";
import { transpor } from "../musica/transposicao";
import { irPara, useConfirmarSaida, useTitulo } from "../rota";
import { matizDoTom, useCenario } from "../universo/cenario";
import { Violino3D } from "../violino/Violino3D";
import { descreverLugar, lugarDaNota } from "../violino/medidas";
import { TelaTreino } from "./TelaTreino";

interface Props {
  id: number;
  modo: "ver" | "editar" | "treinar";
  aoPerderAcesso: () => void;
}

export function TelaPartitura({ id, modo, aoPerderAcesso }: Props) {
  const [partitura, setPartitura] = useState<Partitura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  const carregar = useCallback(() => {
    setErro(null);
    lerPartitura(id).then((p) => {
      setPartitura(p);
      setVersao((v) => v + 1);
    }, (e: Error) => {
      if (e instanceof ErroApi && e.status === 401) aoPerderAcesso();
      else setErro(e.message);
    });
  }, [id, aoPerderAcesso]);
  useEffect(carregar, [carregar]);
  const [erroTom, setErroTom] = useState<string | null>(null);
  /** Uma gravação por vez, para valer sempre a última escolha. */
  const fila = useRef<Promise<unknown>>(Promise.resolve());
  const noTom = useMemo(() => partitura && transpor(partitura, partitura.tom), [partitura]);

  useCenario(partitura && modo !== "treinar" ? {
    tipo: "planeta", id, pouso: false, andando: false,
    matiz: matizDoTom(partitura.tom ?? partitura.compassos[0]!.quintas),
  } : null);
  useTitulo(partitura && `${{ ver: "", editar: "Editar: ", treinar: "Treino: " }[modo]}${partitura.titulo}`);

  if (erro)
    return (
      <div className="aviso" role="alert">
        <p>{erro}</p>
        <button type="button" onClick={carregar}>Tentar de novo</button>
        <a href="#/">Voltar à biblioteca</a>
      </div>
    );
  if (!partitura || !noTom) return <p role="status">Abrindo partitura…</p>;
  const mudarTom = (tom: number | null) => {
    setErroTom(null);
    setPartitura({ ...partitura, tom });
    fila.current = fila.current.then(() => escolherTom(id, tom)).catch((e: Error) =>
      setErroTom(`O tom vale só até você sair desta tela: ${e.message}`));
  };
  const corrigirTonalidade = (quintas: number, m: Modo) => {
    setErroTom(null);
    const corrigida = definirTonalidade(conteudoDe(partitura), quintas, m);
    fila.current = fila.current.then(() => salvarPartitura(id, partitura.revisao, corrigida))
      .then((p) => {
        setPartitura(p);
        setVersao((v) => v + 1);
      }, (e: Error) => setErroTom(e.message));
  };
  const tom = <CampoTom original={partitura} erro={erroTom} aoMudar={mudarTom}
    aoCorrigir={corrigirTonalidade} />;
  if (modo === "treinar") return <TelaTreino key={versao} partitura={noTom} tom={tom} />;
  // A edição é sempre no tom original, que é o que fica gravado.
  const editando = modo === "editar";
  const transposta = !editando && noTom !== partitura;
  return <Editor key={`${versao}/${transposta ? partitura.tom : ""}`} editando={editando}
    inicial={conteudoDe(editando ? partitura : noTom)}
    salva={{ partitura, recarregar: carregar, aoSalvar: setPartitura, tom }} />;
}

function conteudoDe({ titulo, compositor, andamentos, compassos }: Partitura): Conteudo {
  return { titulo, compositor, andamentos, compassos };
}

interface Salva {
  partitura: Partitura;
  recarregar: () => void;
  /** Mantém a versão salva para as outras telas da mesma partitura. */
  aoSalvar: (p: Partitura) => void;
  tom: ReactNode;
}

interface EmConferencia {
  avisos: Aviso[];
  salvar: (c: Conteudo) => Promise<Partitura>;
  descartar: () => Promise<unknown>;
  /** Campo da fórmula de compasso, que remonta a importação. */
  formula: (alterado: boolean) => ReactNode;
  /** Trechos da foto; cada compasso inicial aponta para o seu. */
  setores: Setor[];
  variasPaginas: boolean;
  foto: (marcas: Marca[], atual: number, aoEscolher: (id: number) => void) => ReactNode;
  trecho: (lugar: Lugar, titulo: string) => ReactNode;
}

type PropsEditor = { inicial: Conteudo; editando: boolean }
  & ({ salva: Salva; conferencia?: undefined } | { salva?: undefined; conferencia: EmConferencia });

/** Edita uma partitura salva ou confere uma importação antes de salvar. */
export function Editor({ inicial, editando, salva, conferencia }: PropsEditor) {
  const [estado, agir] = useReducer(reduzir, inicial, iniciar);
  const [revisao, setRevisao] = useState(salva?.partitura.revisao ?? 0);
  const [conferidos, setConferidos] = useState<ReadonlySet<Evento[]>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [falha, setFalha] = useState<{ mensagem: string; conflito: boolean } | null>(null);
  const { conteudo, selecao, noFim } = estado;
  const alterado = conteudo !== estado.salvo;
  const semTitulo = !conteudo.titulo.trim();
  const digitacoes = useMemo(() => digitar(conteudo.compassos), [conteudo.compassos]);
  const compasso = conteudo.compassos[selecao.c]!;
  const evento = compasso.eventos[selecao.i]!;
  const nota = digitacoes[selecao.c]![selecao.i] ?? null;
  const semSolucao = digitacoes.flat().filter((d) => d && !d.digitacao).length;
  const base = `/partitura/${salva?.partitura.id}`;
  const podeSalvar = (alterado || conferencia !== undefined) && !salvando && !semTitulo;
  useConfirmarSaida(alterado);
  // Em tela pequena, a pauta acompanha a rolagem para não sumir atrás das ferramentas.
  const pautaFixa = useMidia("(max-width: 700px) and (min-height: 600px)") && editando;

  // O aviso acompanha os eventos do compasso: corrigir o compasso o resolve, e
  // inserir ou remover outros compassos não o desloca.
  const avisos = conferencia?.avisos;
  const [avisosIniciais] = useState(() => {
    const porEventos = new Map<Evento[], string[]>();
    for (const { compasso: c, mensagem } of avisos ?? []) {
      if (c === null) continue;
      const { eventos } = inicial.compassos[c]!;
      porEventos.set(eventos, [...(porEventos.get(eventos) ?? []), mensagem]);
    }
    return porEventos;
  });
  const pendentes = useMemo(() => conteudo.compassos.flatMap(({ eventos }, c): Pendente[] => {
    const mensagens = conferidos.has(eventos) ? undefined : avisosIniciais.get(eventos);
    return mensagens ? [{ c, eventos, mensagens }] : [];
  }), [conteudo.compassos, conferidos, avisosIniciais]);
  const duvidas = useMemo(() => new Set(pendentes.map((p) => p.c)), [pendentes]);

  // --- Setores da conferência ---
  const [aprovados, setAprovados] = useState<ReadonlySet<number>>(new Set());
  const [menuAberto, setMenuAberto] = useState(false);
  const [inteira, setInteira] = useState(false);
  const [verViolino, setVerViolino] = useState(false);
  const setores = useMemo((): SetorNaTela[] => {
    if (!conferencia) return [];
    return [...compassosPorSetor(conteudo.compassos)].map(([id, compassos]) => {
      const lugar = conferencia.setores[id]!.lugar;
      return {
        id, compassos, linha: lugar && lugar.linha + 1, pagina: lugar && lugar.pagina + 1,
        situacao: compassos.some((c) => duvidas.has(c)) ? "duvida" : aprovados.has(id) ? "conferido" : "livre",
      };
    });
  }, [conferencia, conteudo.compassos, duvidas, aprovados]);
  const setorAtual = setores.find((s) => s.id === compasso.setor);
  const lugar = setorAtual && conferencia?.setores[setorAtual.id]!.lugar;
  const trecho = !inteira && setorAtual
    ? [setorAtual.compassos[0]!, setorAtual.compassos.at(-1)!] as const : null;
  const selecionar = (c: number, i = 0) => agir({ tipo: "selecionar", posicao: { c, i } });
  const irAoSetor = (s: SetorNaTela) => {
    setMenuAberto(false);
    // Vai direto à dúvida, se houver.
    selecionar(s.compassos.find((c) => duvidas.has(c)) ?? s.compassos[0]!);
  };
  const tocar = (posicao: Posicao) => {
    agir({ tipo: "selecionar", posicao });
    if (!conferencia) return;
    setMenuAberto(true);
    setInteira(false);
  };

  const salvar = useCallback(async () => {
    if (!podeSalvar) return;
    setSalvando(true);
    setFalha(null);
    try {
      if (!salva) {
        const nova = await conferencia.salvar(conteudo);
        agir({ tipo: "salvo", conteudo });
        // Espera a tela liberar o aviso de alterações não salvas.
        setTimeout(() => irPara(`/partitura/${nova.id}`, true));
        return;
      }
      const p = await salvarPartitura(salva.partitura.id, revisao, conteudo);
      setRevisao(p.revisao);
      salva.aoSalvar(p);
      agir({ tipo: "salvo", conteudo });
    } catch (e) {
      setFalha({
        mensagem: (e as Error).message, conflito: e instanceof ErroApi && e.status === 409,
      });
    } finally {
      setSalvando(false);
    }
  }, [podeSalvar, conferencia, salva, revisao, conteudo]);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (editando && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void salvar();
        return;
      }
      if (alvo.closest?.("input, select, textarea")) return;
      const acao = acaoDaTecla(e);
      if (!acao || (!editando && acao.tipo !== "mover")) return;
      e.preventDefault();
      agir(acao);
    }
    addEventListener("keydown", aoTeclar);
    return () => removeEventListener("keydown", aoTeclar);
  }, [editando, salvar]);

  async function apagar() {
    try {
      if (salva) {
        const { id, titulo, importacao } = salva.partitura;
        if (!(await excluirMusica({ id, titulo, importada: importacao !== null }))) return;
      } else {
        if (!confirm("Descartar esta importação e os arquivos enviados?")) return;
        await conferencia.descartar();
      }
      agir({ tipo: "salvo", conteudo });
      // Espera a tela liberar o aviso de alterações não salvas.
      setTimeout(() => irPara("/", true));
    } catch (e) {
      setFalha({ mensagem: (e as Error).message, conflito: false });
    }
  }

  const tela = (
    <>
      <nav><a href="#/">← Biblioteca</a></nav>
      <div className="cabecalho titulo-da-musica">
        <div>
          <h1>{conteudo.titulo || "Sem título"}</h1>
          <p className="suave">
            {[conteudo.compositor, nomeTonalidade(compasso.quintas, compasso.modo),
              `${compasso.tempos}/${compasso.unidade}`, `${conteudo.andamentos[0]!.bpm} BPM`]
              .filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="acoes">
          {editando && (
            <>
              <button type="button" onClick={salvar} disabled={!podeSalvar}>
                {salvando ? "Salvando…" : conferencia ? "Salvar na biblioteca"
                  : alterado ? "Salvar" : "Salvo"}
              </button>
              <button type="button" className="secundario" disabled={!estado.passado.length}
                onClick={() => agir({ tipo: "desfazer" })}>Desfazer</button>
              <button type="button" className="secundario" disabled={!estado.futuro.length}
                onClick={() => agir({ tipo: "refazer" })}>Refazer</button>
            </>
          )}
          {salva && (editando
            ? <a className="botao secundario" href={`#${base}`}>Fechar edição</a>
            : (
              <>
                <a className="botao grande" href={`#${base}/treinar`}>Treinar</a>
                <a className="botao secundario" href={`#${base}/editar`}>Editar</a>
                <button type="button" className="perigo" onClick={apagar}>Excluir</button>
              </>
            ))}
        </div>
      </div>

      {falha && (
        <div className="aviso" role="alert">
          <p>{falha.mensagem}</p>
          {falha.conflito && salva && (
            <button type="button" onClick={() => {
              if (confirm("Descartar as alterações desta tela e abrir a versão salva?")) salva.recarregar();
            }}>Abrir a versão salva</button>
          )}
        </div>
      )}
      {semSolucao > 0 && (
        <p className="erro">
          {semSolucao === 1 ? "1 nota está" : `${semSolucao} notas estão`} fora do alcance
          do violino e sem digitação.
        </p>
      )}

      {salva && !editando && salva.tom}
      {salva && editando && salva.partitura.tom !== null && (
        <p className="suave">
          Você está editando no tom original. O tom escolhido para tocar volta quando fechar a edição.
        </p>
      )}
      {avisos && (
        <Setores avisos={avisos} pendentes={pendentes} setores={setores} atual={compasso.setor!}
          compasso={selecao.c} variasPaginas={conferencia!.variasPaginas}
          aoIr={irAoSetor} aoIrAoCompasso={(c) => selecionar(c)}
          aoConferir={(eventos) => setConferidos((x) => new Set(x).add(eventos))}
          aoAprovar={(s, proximo) => {
            setConferidos((x) => new Set([...x, ...s.compassos.map((c) => conteudo.compassos[c]!.eventos)]));
            setAprovados((x) => new Set(x).add(s.id));
            if (proximo) irAoSetor(proximo);
            else setMenuAberto(false);
          }} />
      )}

      {conferencia && setorAtual && (
        <>
          {lugar && conferencia.trecho(
            lugar, `Na foto: ${nomeDosCompassos(setorAtual.compassos)}`)}
          <div className="cabecalho">
            <p>{inteira ? "Como o aplicativo leu: partitura inteira" : "Como o aplicativo leu: só este setor"}</p>
            <button type="button" className="secundario" aria-pressed={inteira}
              onClick={() => setInteira(!inteira)}>Ver partitura inteira</button>
          </div>
        </>
      )}
      <Pauta conteudo={conteudo} digitacoes={digitacoes} selecao={selecao} duvidas={duvidas}
        compacta={pautaFixa && !conferencia} fixa={pautaFixa && !conferencia} trecho={trecho}
        aoSelecionar={tocar} />
      {conferencia && (menuAberto
        ? <MenuNota evento={evento} compasso={selecao.c} posicao={selecao.i} agir={agir}
            aviso={estado.aviso} aoFechar={() => setMenuAberto(false)} />
        : <p className="dica-toque">Toque em uma nota para mudar, adicionar ou remover.</p>)}
      <Legenda />

      {editando && !conferencia &&
        <Ferramentas agir={agir} evento={evento} figura={estado.figura} pontos={estado.pontos} />}
      {conferencia && (
        <details className="mais-ferramentas">
          <summary>Mais ferramentas e atalhos de teclado</summary>
          <Ferramentas agir={agir} evento={evento} figura={estado.figura} pontos={estado.pontos} />
        </details>
      )}
      <p className={estado.aviso ? "erro" : "suave"} role="status">
        {estado.aviso ?? (editando && noFim
          ? "Fim da partitura. A próxima nota cria um compasso." : "")}
      </p>

      <section className="painel" aria-labelledby="titulo-compasso">
        <h2 id="titulo-compasso">Compasso {selecao.c + 1} de {conteudo.compassos.length}</h2>
        <ul className="notas">
          {compasso.eventos.map((e, i) => (
            <li key={i}>
              <button type="button" className="nota" aria-pressed={i === selecao.i}
                style={{ borderColor: corDe(digitacoes[selecao.c]![i]) }}
                onClick={() => tocar({ c: selecao.c, i })}>
                <strong>{e.altura ? nomeAltura(e.altura) : "Pausa"}</strong>
                <span>{nomeDuracao(e)}</span>
                {digitacoes[selecao.c]![i]?.digitacao &&
                  <span>{descreverDigitacao(digitacoes[selecao.c]![i]!.digitacao!)}</span>}
              </button>
            </li>
          ))}
        </ul>
        <Detalhes evento={evento} nota={nota} quintas={compasso.quintas}
          prolongamento={ehProlongamento(conteudo, selecao.c, selecao.i)}
          agir={editando ? agir : null} />
        {!conferencia && (
          <details className="entender" onToggle={(e) => setVerViolino(e.currentTarget.open)}>
            <summary>Ver no violino</summary>
            {verViolino && <NoViolino evento={evento} nota={nota} />}
          </details>
        )}
        <details className="entender">
          <summary>Entender este trecho</summary>
          <dl>
            {explicar(conteudo, selecao.c, selecao.i).map((x) => (
              <div key={x.topico}>
                <dt>{x.titulo}</dt>
                <dd>{x.texto} <a href={`#/teoria/${x.topico}`} aria-label={`Saber mais: ${x.titulo}`}>Saber mais</a></dd>
              </div>
            ))}
          </dl>
        </details>
      </section>

      {editando && (
        <section className="painel formulario" aria-labelledby="titulo-dados">
          <h2 id="titulo-dados" className="largo">Dados da partitura</h2>
          <label className="largo">
            Título
            <input value={conteudo.titulo} maxLength={200} aria-invalid={semTitulo}
              onChange={(e) => agir({ tipo: "texto", campo: "titulo", valor: e.target.value })} />
          </label>
          <label className="largo">
            Compositor (opcional)
            <input value={conteudo.compositor ?? ""} maxLength={200}
              onChange={(e) => agir({ tipo: "texto", campo: "compositor", valor: e.target.value })} />
          </label>
          {conferencia?.formula(alterado)}
          <CampoTonalidade quintas={compasso.quintas} modo={compasso.modo}
            aoMudar={(quintas, modo) => agir({ tipo: "tonalidade", quintas, modo })} />
          <CampoNumero rotulo="BPM inicial" valor={conteudo.andamentos[0]!.bpm} min={20} max={300}
            aoMudar={(bpm) => agir({ tipo: "bpm", bpm })} />
          <div className="acoes largo">
            <button type="button" className="perigo" onClick={apagar}>
              {salva ? "Excluir música" : "Descartar importação"}
            </button>
          </div>
        </section>
      )}
      {salva && salva.partitura.importacao !== null &&
        <VerOriginal importacao={salva.partitura.importacao} />}
    </>
  );
  if (!conferencia) return tela;
  const marcas = setores.flatMap((s, n): Marca[] => {
    const onde = conferencia.setores[s.id]!.lugar;
    return onde ? [{ id: s.id, numero: n + 1, lugar: onde, situacao: s.situacao }] : [];
  });
  return (
    <>
      {conferencia.foto(marcas, compasso.setor!, (id) => irAoSetor(setores.find((s) => s.id === id)!))}
      <div className="conferir">{tela}</div>
    </>
  );
}

const corDe = (n: NotaDigitada | null | undefined) =>
  n?.digitacao ? COR_CORDA[n.digitacao.corda] : undefined;

function ehProlongamento({ compassos }: Conteudo, c: number, i: number): boolean {
  const anterior = i > 0 ? compassos[c]!.eventos[i - 1] : compassos[c - 1]?.eventos.at(-1);
  return anterior?.ligada ?? false;
}

function Legenda() {
  return (
    <p className="legenda">
      {CORDAS.map((c) => (
        <span key={c.id}><i style={{ background: COR_CORDA[c.id] }} />{c.nome}</span>
      ))}
      <span>↓ dedo baixo</span>
      <span>↑ dedo alto</span>
      <span>0 corda solta</span>
    </p>
  );
}

function Detalhes({ evento, nota, quintas, prolongamento, agir }: {
  evento: Evento; nota: NotaDigitada | null; quintas: number; prolongamento: boolean;
  agir: ((a: Acao) => void) | null;
}) {
  if (!evento.altura) return <p>Pausa de {nomeDuracao(evento)}: silêncio.</p>;
  const opcoes = candidatos(evento.altura);
  const acidente = explicarAcidente(evento.altura, quintas);
  const escolhida = nota?.origem === "manual"
    ? opcoes.findIndex((d) => mesmaDigitacao(d, nota.digitacao!)) : -1;
  return (
    <div className="detalhes-nota">
      <p>
        <strong>{nomeAltura(evento.altura)}</strong>, {nomeDuracao(evento)}
        {evento.ligada && ", ligada à próxima"}
        {nota?.digitacao && `: ${descreverDigitacao(nota.digitacao)}${nota.digitacao.posicao === 1 ? ", primeira posição" : ""}`}.
        {acidente && ` ${acidente}`}
      </p>
      {nota?.problema && <p className="erro">{nota.problema}</p>}
      {agir && prolongamento && (
        <p className="suave">Prolongamento: a digitação é a da nota em que a ligadura começa.</p>
      )}
      {agir && !prolongamento && opcoes.length > 0 && (
        <label>
          Digitação
          <select value={escolhida} onChange={(e) => agir({
            tipo: "digitacao", digitacao: opcoes[Number(e.target.value)] ?? null,
          })}>
            <option value={-1}>Automática</option>
            {opcoes.map((d, k) => <option key={k} value={k}>{descreverDigitacao(d)}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function NoViolino({ evento, nota }: { evento: Evento; nota: NotaDigitada | null }) {
  const d = nota?.digitacao;
  const lugar = evento.altura && d ? lugarDaNota(evento.altura, d) : null;
  return (
    <div className="no-violino">
      <Violino3D atual={lugar} alcance={Math.max(7, lugar?.semitons ?? 0)} />
      <p role="status">
        {lugar ? <><strong>{nomeAltura(evento.altura!)}</strong>: {descreverDigitacao(d!)}. {descreverLugar(d!.corda, lugar.semitons)}</>
          : evento.altura ? "Esta nota fica fora do alcance do violino." : "Pausa: nenhum dedo."}
      </p>
    </div>
  );
}

function Ferramentas({ agir, evento, figura, pontos }: {
  agir: (a: Acao) => void; evento: Evento; figura: Evento["figura"]; pontos: number;
}) {
  const ehNota = evento.altura !== null;
  return (
    <section className="painel ferramentas" aria-label="Ferramentas de edição">
      <div role="group" aria-label="Duração">
        {FIGURAS.slice(0, 6).map((f, k) => (
          <button key={f} type="button" className="secundario" aria-pressed={f === figura}
            aria-label={NOME_FIGURA[f]} title={`${NOME_FIGURA[f]} (${k + 1})`}
            onClick={() => agir({ tipo: "figura", figura: f })}><IconeFigura figura={f} /></button>
        ))}
        <button type="button" className="secundario" aria-pressed={pontos > 0} title="Ponto (.)"
          onClick={() => agir({ tipo: "ponto" })}>Ponto</button>
        <button type="button" className="secundario" aria-pressed={ehQuialtera(evento)}
          title="Tercina (T)" onClick={() => agir({ tipo: "tercina" })}>Tercina</button>
      </div>
      <div role="group" aria-label="Escrever nota">
        {LETRAS.map((l) => (
          <button key={l} type="button" title={`${NOME_LETRA[l]} (${l})`}
            onClick={() => agir({ tipo: "letra", letra: l })}>{NOME_LETRA[l]}</button>
        ))}
        <button type="button" title="Pausa (P)" onClick={() => agir({ tipo: "pausa" })}>Pausa</button>
      </div>
      <div role="group" aria-label="Ajustar nota">
        {([[-1, "♭", "Bemol", "-"], [0, "♮", "Natural", "0"], [1, "♯", "Sustenido", "+"]] as const)
          .map(([alteracao, sinal, nome, tecla]) => (
            <button key={sinal} type="button" className="secundario" disabled={!ehNota}
              aria-label={nome} title={`${nome} (${tecla})`}
              aria-pressed={evento.altura?.alteracao === alteracao}
              onClick={() => agir({ tipo: "acidente", alteracao })}>{sinal}</button>
          ))}
        <button type="button" className="secundario" disabled={!ehNota} title="Subir um grau (↑)"
          onClick={() => agir({ tipo: "grau", passos: 1 })}>Subir</button>
        <button type="button" className="secundario" disabled={!ehNota} title="Descer um grau (↓)"
          onClick={() => agir({ tipo: "grau", passos: -1 })}>Descer</button>
        <button type="button" className="secundario" disabled={!ehNota} title="Subir uma oitava (Shift+↑)"
          onClick={() => agir({ tipo: "grau", passos: 7 })}>Oitava +</button>
        <button type="button" className="secundario" disabled={!ehNota} title="Descer uma oitava (Shift+↓)"
          onClick={() => agir({ tipo: "grau", passos: -7 })}>Oitava −</button>
        <button type="button" className="secundario" disabled={!ehNota} aria-pressed={evento.ligada}
          title="Ligar à próxima (L)" onClick={() => agir({ tipo: "ligadura" })}>Ligar</button>
        <button type="button" className="secundario" disabled={!ehNota} title="Apagar nota (Delete)"
          onClick={() => agir({ tipo: "apagar" })}>Apagar nota</button>
        <button type="button" className="secundario" disabled={!ehNota}
          title="Usa a pausa seguinte ou divide esta nota"
          onClick={() => agir({ tipo: "adicionar", onde: "depois" })}>Adicionar nota</button>
        <button type="button" className="secundario" title="Puxa as notas seguintes do compasso"
          onClick={() => agir({ tipo: "remover" })}>Remover e puxar</button>
      </div>
      <div role="group" aria-label="Compassos">
        <button type="button" className="secundario" title="Nota anterior (←)"
          onClick={() => agir({ tipo: "mover", passos: -1 })}>← Anterior</button>
        <button type="button" className="secundario" title="Próxima nota (→)"
          onClick={() => agir({ tipo: "mover", passos: 1 })}>Próxima →</button>
        <button type="button" className="secundario"
          onClick={() => agir({ tipo: "inserirCompasso" })}>Inserir compasso</button>
        <button type="button" className="secundario"
          onClick={() => agir({ tipo: "removerCompasso" })}>Remover compasso</button>
      </div>
      <details>
        <summary>Atalhos de teclado</summary>
        <p>
          A a G escrevem Lá, Si, Dó, Ré, Mi, Fá e Sol. 1 a 6 escolhem a duração, da semibreve à
          fusa. P escreve pausa, ponto (.) pontua, T faz tercina e L liga. As setas ↑ e ↓ mudam a
          altura (com Shift, uma oitava) e ← e → mudam a seleção. −, 0 e + aplicam bemol, natural e
          sustenido. Delete apaga, Ctrl+Z desfaz, Ctrl+Y refaz e Ctrl+S salva.
        </p>
      </details>
    </section>
  );
}
