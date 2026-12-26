import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Acesso, enderecoSeguro } from "../acesso";
import { type AndamentoLicao, lerRetomada, registrarResultado } from "../api";
import { CampoNumero } from "../componentes/CampoNumero";
import { Pauta } from "../componentes/Pauta";
import { nomeAltura, nomeDoMidi } from "../musica/alturas";
import { descreverDigitacao, digitar } from "../musica/digitacao";
import { criarExecucao, indiceEm } from "../musica/execucao";
import type { Partitura } from "../musica/tipos";
import { useMidia } from "../midia";
import { ComoGravar } from "../treino/ComoGravar";
import { Pendulo } from "../treino/Pendulo";
import { Pista } from "../treino/Pista";
import { Pista3D } from "../treino/Pista3D";
import { ResultadoGravacao } from "../treino/ResultadoGravacao";
import { contar } from "../treino/avaliacao";
import { batidaEm, listarTempos } from "../treino/batida";
import { microfoneDisponivel } from "../treino/microfone";
import { type Preferencias, usePreferencias } from "../treino/preferencias";
import { contarSequencia } from "../treino/recompensas";
import { useSessao } from "../treino/sessao";
import { useGravacao } from "../treino/useGravacao";
import { useTelaLigada } from "../treino/useTelaLigada";
import { useTreino } from "../treino/useTreino";
import { matizDoTom, useAncora, useCenario } from "../universo/cenario";
import { LicaoNoResultado } from "./Metodo";
import { Violino3D } from "../violino/Violino3D";
import { lugarDaNota } from "../violino/medidas";

/** Celular deitado: não sobra altura para a partitura. */
const BAIXA = "(max-height: 500px)";
/** Ao lado da pista só cabe o violino em tela larga. */
const CABE_VIOLINO = "(min-width: 1100px) and (min-height: 600px)";
/** Parte das notas que o servidor exige para a gravação valer na lição do método. */
const COBERTURA = 0.9;
const RETRATO = "(orientation: portrait) and (max-width: 700px)";

export function TelaTreino({ partitura, tom }: {
  partitura: Partitura;
  /** Campo para escolher o tom. */
  tom: ReactNode;
}) {
  const [p, mudar] = usePreferencias();
  const digitacoes = useMemo(() => digitar(partitura.compassos), [partitura]);
  const execucao = useMemo(() => criarExecucao(partitura, digitacoes), [partitura, digitacoes]);
  const ultimo = partitura.compassos.length;
  const [repetir, setRepetir] = useState(false);
  const [de, setDe] = useState(1);
  const [ate, setAte] = useState(Math.min(2, ultimo));
  const loop = useMemo(() => repetir ? {
    inicio: execucao.compassos[de - 1]!.inicio, fim: execucao.compassos[ate - 1]!.fim,
  } : null, [repetir, de, ate, execucao]);
  const t = useTreino(execucao, p, loop);
  const { transporte } = t;
  const gravacao = useGravacao(execucao, t, p, repetir);
  const gravando = gravacao.estado === "gravando";
  useTelaLigada(t.tocando || gravando);
  // A pista corre sobre o planeta da música, e o chão só anda enquanto ela toca.
  const palco = useRef<HTMLDivElement>(null);
  useAncora(palco);
  useCenario({
    tipo: "planeta", id: partitura.id, pouso: true, andando: t.tocando,
    matiz: matizDoTom(partitura.compassos[0]!.quintas),
  });
  /** Aqui o microfone não funciona, mas no endereço seguro funciona. */
  const paraGravar = enderecoSeguro(useContext(Acesso));
  const { avaliacao, iniciar: iniciarGravacao, terminar: terminarGravacao, regravar } = gravacao;
  const marcas = useMemo(() => new Map([...avaliacao?.notas ?? []].map(([k, v]) => {
    const { c, i } = execucao.notas[k]!;
    return [`${c}/${i}`, v.situacao] as const;
  })), [avaliacao, execucao]);
  const sequencia = useMemo(() => (avaliacao ? contarSequencia(avaliacao).atual : 0), [avaliacao]);
  const [gaveta, setGaveta] = useState<"ajustes" | "resultado" | "microfone" | null>(null);
  const { resultado } = gravacao;
  useEffect(() => setGaveta((g) => (resultado ? "resultado" : g === "resultado" ? null : g)), [resultado]);
  const [licao, setLicao] = useState<{ andamento: AndamentoLicao; inteira: boolean } | null>(null);
  const [erroLicao, setErroLicao] = useState(false);
  useEffect(() => {
    setLicao(null);
    setErroLicao(false);
    if (!resultado) return;
    const { certa: certas, julgadas } = contar(resultado.avaliacao);
    const total = execucao.notas.length;
    if (!julgadas || !total) return;
    let vivo = true;
    // A velocidade pode ter mudado no meio: vale a menor.
    const velocidade = Math.round(100 * Math.min(...transporte.passagens.map((x) => x.velocidade)));
    registrarResultado(partitura.id, { certas, julgadas, total, velocidade }).then(
      (andamento) => vivo && andamento && setLicao({ andamento, inteira: julgadas >= COBERTURA * total }),
      () => vivo && setErroLicao(true));
    return () => { vivo = false; };
  }, [resultado, execucao, partitura.id, transporte]);
  const [suporta3d, setSuporta3d] = useState(true);
  const semSuporte = useCallback(() => setSuporta3d(false), []);
  const em3d = p.pista === "3d" && suporta3d;
  const baixa = useMidia(BAIXA);
  const lerQuadro = () => {
    const pos = t.lerPosicao();
    return {
      tempo: pos.tempo, contagem: pos.contagem, loop, grande: p.elementosGrandes, efeitos: !p.reduzirEfeitos,
      atual: passo ? indiceEm(execucao.notas, pos.real) : null,
    };
  };
  const tempos = useMemo(() => listarTempos(execucao), [execucao]);
  const retrato = useMidia(RETRATO);
  const vertical = p.orientacao === "automatica" ? retrato : p.orientacao === "vertical";
  const passo = p.modo === "passo";

  const evento = execucao.eventos[t.evento]!;
  const nota = notaDoEvento(execucao, t.evento);
  const proxima = execucao.notas[indiceEm(execucao.notas, evento.inicio) + 1];
  const bpm = partitura.andamentos.filter((_, k) =>
    k === 0 || inicioDoAndamento(partitura, execucao, k) <= evento.inicio + 1e-6).at(-1)!.bpm;
  const cabeViolino = useMidia(CABE_VIOLINO);
  const noBraco = (n: typeof nota | undefined) =>
    (n?.digitada?.digitacao ? lugarDaNota(n.altura, n.digitada.digitacao) : null);
  const alcance = useMemo(() => execucao.notas.reduce((maior, n) => Math.max(maior,
    n.digitada?.digitacao ? lugarDaNota(n.altura, n.digitada.digitacao).semitons : 0), 7), [execucao]);
  const altas = execucao.notas.filter((n) => (n.digitada?.digitacao?.posicao ?? 1) > 1).length;
  const semSolucao = execucao.notas.filter((n) => !n.digitada?.digitacao).length;

  const { alternar, irPara } = t;
  const noFim = t.evento === execucao.eventos.length - 1
    && t.lerPosicao().real >= execucao.duracao - 0.01;
  const { registrarPasso, falhou } = useSessao(t.tocando, {
    partitura: partitura.id, velocidade: p.velocidade, modo: p.modo,
    trecho: repetir ? { de: de - 1, ate: ate - 1 } : null,
    compasso: noFim || evento.c === 0 ? null : evento.c,
  });
  const { passar: passarNota } = t;
  const passar = useCallback((d: 1 | -1) => {
    registrarPasso();
    return passarNota(d);
  }, [registrarPasso, passarNota]);

  const [retomado, setRetomado] = useState<number | null>(null);
  const mexeu = useRef(false);
  if (t.tocando || t.evento > 0) mexeu.current = true;
  useEffect(() => {
    let vivo = true;
    lerRetomada(partitura.id).then(({ compasso }) => {
      // A partitura pode ter encolhido desde o último treino.
      const alvo = compasso ? execucao.compassos[compasso] : undefined;
      if (!vivo || mexeu.current || !alvo) return;
      irPara(alvo.inicio);
      setRetomado(compasso);
    }, () => undefined); // Sem retomada, começa do início.
    return () => {
      vivo = false;
    };
  }, [partitura.id, execucao, irPara]);
  const pularCompasso = useCallback((d: 1 | -1) => {
    const alvo = execucao.compassos[Math.max(0, Math.min(ultimo - 1, evento.c + d))]!;
    irPara(alvo.inicio);
  }, [execucao, evento.c, irPara, ultimo]);
  const avancar = useCallback((d: 1 | -1) => (passo ? void passar(d) : pularCompasso(d)),
    [passo, passar, pularCompasso]);
  const principal = useCallback(() => void (passo ? passar(1) : alternar()), [passo, passar, alternar]);
  const recomecar = useCallback(() => {
    mexeu.current = true;
    setRetomado(null);
    if (gravando) void regravar(loop?.inicio ?? 0);
    else irPara(loop?.inicio ?? 0);
  }, [gravando, irPara, loop, regravar]);
  const gravar = useCallback(() => {
    if (passo) return;
    void (gravando ? terminarGravacao() : iniciarGravacao());
  }, [gravando, iniciarGravacao, passo, terminarGravacao]);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const alvo = e.target as HTMLElement;
      if (alvo.closest?.("select, textarea, input:not([type=checkbox], [type=range])")) return;
      // Espaço em um botão ou caixa com foco já o aciona; as setas movem o controle deslizante.
      if (e.key === " " && alvo.closest?.("button, a, summary, input, audio")) return;
      if (alvo.closest?.("input[type=range], audio") && /^(Arrow|Home)/.test(e.key)) return;
      const acao = {
        " ": principal, ArrowRight: () => avancar(1), ArrowLeft: () => avancar(-1), Home: recomecar,
        r: recomecar, g: gravar, Escape: () => setGaveta(null),
        // Com ou sem Shift: no teclado, < e > ficam sobre a vírgula e o ponto.
        "<": () => pularCompasso(-1), ",": () => pularCompasso(-1),
        ">": () => pularCompasso(1), ".": () => pularCompasso(1),
      }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!acao) return;
      if (e.repeat && [" ", "r", "g"].includes(e.key.toLowerCase())) return e.preventDefault();
      e.preventDefault();
      acao();
    }
    addEventListener("keydown", aoTeclar);
    return () => removeEventListener("keydown", aoTeclar);
  }, [principal, avancar, recomecar, gravar, pularCompasso]);

  return (
    // Depois de um clique, o foco sai do botão: assim, Espaço sempre pausa e continua.
    <div className="treino" onClick={(e) => {
      const foco = document.activeElement;
      if (e.detail > 0 && foco instanceof HTMLElement && foco.matches("button, input[type=checkbox], input[type=range]"))
        foco.blur();
    }}>
      <h1 className="so-leitor">Treino: {partitura.titulo}</h1>

      <div className="cabine">
        <nav>
          <a href={`#/partitura/${partitura.id}`} title={partitura.titulo}>← <span>{partitura.titulo}</span></a>
        </nav>
        <div className="agora">
          <p>
            <span className="suave">{nota ? "Nota" : "Pausa"}</span>{" "}
            <strong>{nota ? nomeAltura(nota.altura) : "—"}</strong>{" "}
            {nota && (nota.digitada?.digitacao
              ? `${descreverDigitacao(nota.digitada.digitacao)}${
                nota.digitada.digitacao.posicao === 1 ? ", 1ª posição" : ""}` : "sem digitação")}
          </p>
          {!passo && p.pendulo && (
            <Pendulo total={execucao.compassos[evento.c]!.pulsos} parado={p.reduzirEfeitos}
              ler={() => (t.transporte.tocando ? batidaEm(execucao, tempos, t.transporte.posicao()) : null)} />
          )}
          <p className="suave">
            Compasso {evento.c + 1} de {ultimo}
            {proxima && ` · Próxima: ${nomeAltura(proxima.altura)}`}
          </p>
        </div>
        {resultado && !gravando && gaveta !== "resultado" && (
          <button type="button" className="secundario ajustes" onClick={() => setGaveta("resultado")}>
            ★ <span>Resultado</span>
          </button>
        )}
        <button type="button" className="secundario ajustes" aria-expanded={gaveta === "ajustes"}
          aria-controls="gaveta-ajustes" onClick={() => setGaveta(gaveta === "ajustes" ? null : "ajustes")}>
          ⚙ <span>Ajustes</span>
        </button>
      </div>

      {p.mostrarPartitura && !baixa && (
        <Pauta conteudo={partitura} digitacoes={digitacoes} selecao={evento} compacta marcas={marcas}
          aoSelecionar={({ c, i }) =>
            irPara(execucao.eventos.find((e) => e.c === c && e.i === i)!.inicio)} />
      )}

      <div ref={palco} className="palco">
        {em3d ? (
          <Pista3D execucao={execucao} avaliacao={avaliacao} sequencia={gravando ? sequencia : 0}
            aoTocar={principal} aoFalhar={semSuporte} lerQuadro={lerQuadro} />
        ) : (
          <Pista execucao={execucao} vertical={vertical} avaliacao={avaliacao} aoTocar={principal}
            lerQuadro={() => ({ ...lerQuadro(), vertical })} />
        )}
        {gravando && sequencia >= 3 && (
          // A chave nova a cada acerto refaz o salto do número.
          <p key={sequencia} className={`sequencia${sequencia % 10 === 0 ? " marco" : ""}`}>
            <strong>{sequencia}</strong> seguidas!
          </p>
        )}
        {em3d && p.violino && cabeViolino && (
          <Violino3D className="ao-lado" controles={false} alcance={alcance} atual={noBraco(nota)} proximo={noBraco(proxima)} />
        )}
        <div className="recados">
          {gravando && (
            <div className="ouvindo">
              <span className="ponto" aria-hidden="true" />
              <span>{t.tocando ? "Ouvindo" : "Gravação em pausa"}</span>
              <meter min={0} max={0.2} value={Math.min(0.2, gravacao.aoVivo?.volume ?? 0)} aria-label="Volume do microfone" />
              <strong>{gravacao.aoVivo?.midi != null
                ? nomeDoMidi(Math.round(gravacao.aoVivo.midi), partitura.compassos[evento.c]!.quintas) : "—"}</strong>
              <span className="suave">
                {p.fones ? "Use fones: a melodia está tocando." : "A melodia fica muda para não entrar no microfone."}
              </span>
            </div>
          )}
          {gravacao.erro && <p className="erro" role="alert">{gravacao.erro}</p>}
          {retomado !== null && !t.tocando && evento.c === retomado && (
            <p className="suave" role="status">
              Continuando do compasso {retomado + 1}, onde você parou. Use Recomeçar para voltar ao início.
            </p>
          )}
          {falhou && <p className="erro">O tempo deste treino ainda não foi salvo. Vou tentar de novo.</p>}
          {t.erroSom && <p className="erro" role="alert">O navegador não liberou o som. Toque de novo.</p>}
        </div>
      </div>

      <div className="painel-nave">
        <div className="transporte">
          <button type="button" className="secundario" onClick={recomecar} title="R">Recomeçar</button>
          <button type="button" className="secundario" onClick={() => avancar(-1)} title={passo ? "Seta ←" : "Tecla <"}>
            {passo ? "← Nota" : "← Compasso"}
          </button>
          <button type="button" className="principal" onClick={principal} title="Espaço">
            {passo ? "Próxima nota" : t.tocando ? "Pausar" : gravando ? "Continuar" : "Tocar"}
          </button>
          {!passo && (
            <button type="button" className="secundario" onClick={() => avancar(1)} title="Tecla >">
              Compasso →
            </button>
          )}
          {!passo && microfoneDisponivel() && (
            <button type="button" className={`gravar${gravando ? " ligado" : ""}`} onClick={gravar} title="G"
              disabled={gravacao.estado === "abrindo" || gravacao.estado === "avaliando"}>
              {{ parada: "● Gravar", abrindo: "Ligando…", gravando: "■ Ver resultado", avaliando: "Avaliando…" }[gravacao.estado]}
            </button>
          )}
          {!passo && !microfoneDisponivel() && paraGravar && (
            <button type="button" className="gravar" aria-expanded={gaveta === "microfone"}
              aria-controls="gaveta-microfone" onClick={() => {
                t.pausar();
                setGaveta("microfone");
              }}>● Gravar</button>
          )}
        </div>
        <p className="atalhos suave">
          <kbd>Espaço</kbd> {passo ? "próxima nota" : "pausa e continua"} <kbd>R</kbd> recomeça{" "}
          <kbd>&lt;</kbd> <kbd>&gt;</kbd> compasso anterior e próximo
          {!passo && microfoneDisponivel() && <> <kbd>G</kbd> grava</>}
        </p>
      </div>

      <aside id="gaveta-ajustes" className={`gaveta${gaveta === "ajustes" ? " aberta" : ""}`}
        aria-label="Ajustes do treino" inert={gaveta !== "ajustes"}>
        <div className="cabecalho">
          <h2>Ajustes</h2>
          <button type="button" className="secundario" onClick={() => setGaveta(null)}>Fechar</button>
        </div>
        {altas > 0 && (
          <p className="suave">
            {altas === 1 ? "1 nota não cabe" : `${altas} notas não cabem`} na primeira posição: nelas,
            a pista mostra a posição da mão junto do dedo (por exemplo, 3ª).
          </p>
        )}
        {semSolucao > 0 && (
          <p className="erro">
            {semSolucao === 1 ? "1 nota está" : `${semSolucao} notas estão`} fora do alcance
            do violino e {semSolucao === 1 ? "aparece" : "aparecem"} com “?”.
          </p>
        )}

        <section className="controles" aria-label="Controles">
          <fieldset>
            <legend>Modo</legend>
            <div className="opcoes">
              {([["continuo", "Contínuo"], ["passo", "Passo a passo"]] as const).map(([modo, nome]) => (
                <button key={modo} type="button" className="secundario" aria-pressed={p.modo === modo}
                  onClick={() => mudar({ modo })}>{nome}</button>
              ))}
            </div>
            {passo && <p className="suave">Toque a nota no violino e avance quando quiser. Neste modo o aplicativo não ouve você: para gravar, use o Contínuo.</p>}
          </fieldset>
          <fieldset>
            <legend>Tom</legend>
            {tom}
          </fieldset>
          <fieldset>
            <legend>Velocidade</legend>
            <Deslizante rotulo={`${p.velocidade}% · ${(bpm * p.velocidade / 100).toLocaleString("pt-BR")} BPM`}
              valor={p.velocidade} min={25} max={150} passo={5} aoMudar={(velocidade) => mudar({ velocidade })} />
            <Caixa marcada={p.contagem} aoMudar={(contagem) => mudar({ contagem })}>
              Contagem de um compasso antes
            </Caixa>
          </fieldset>
          <fieldset>
            <legend>Som de referência</legend>
            <Caixa marcada={p.referencia} aoMudar={(referencia) => mudar({ referencia })}>Tocar a melodia</Caixa>
            <Deslizante rotulo={`Volume da melodia: ${p.volumeReferencia}%`} valor={p.volumeReferencia}
              min={0} max={100} passo={5} aoMudar={(volumeReferencia) => mudar({ volumeReferencia })} />
          </fieldset>
          <fieldset>
            <legend>Gravação</legend>
            {microfoneDisponivel() ? (
              <>
                <Caixa marcada={p.fones} aoMudar={(fones) => mudar({ fones })}>
                  Estou de fones: tocar a melodia enquanto gravo
                </Caixa>
                <p className="suave">
                  Sem fones, a melodia fica muda na gravação. O som é analisado neste aparelho e não vai
                  para a internet.
                </p>
              </>
            ) : (
              paraGravar
                ? <button type="button" className="secundario" onClick={() => setGaveta("microfone")}>Como gravar neste celular</button>
                : <p className="suave">O navegador não oferece o microfone aqui. Grave pelo computador.</p>
            )}
          </fieldset>
          <fieldset>
            <legend>Metrônomo</legend>
            <Caixa marcada={p.pendulo} aoMudar={(pendulo) => mudar({ pendulo })}>Mostrar o pêndulo</Caixa>
            <Caixa marcada={p.metronomo} aoMudar={(metronomo) => mudar({ metronomo })}>Marcar o pulso</Caixa>
            <Caixa marcada={p.subdivisoes} aoMudar={(subdivisoes) => mudar({ subdivisoes })}>
              Marcar também as subdivisões
            </Caixa>
            <Deslizante rotulo={`Volume do metrônomo: ${p.volumeMetronomo}%`} valor={p.volumeMetronomo}
              min={0} max={100} passo={5} aoMudar={(volumeMetronomo) => mudar({ volumeMetronomo })} />
          </fieldset>
          <fieldset>
            <legend>Repetir trecho</legend>
            <Caixa marcada={repetir} aoMudar={setRepetir}>Repetir sem parar</Caixa>
            <div className="par">
              <CampoNumero rotulo="Do compasso" valor={de} min={1} max={ultimo} aoMudar={(n) => {
                setDe(n);
                if (n > ate) setAte(n);
              }} />
              <CampoNumero rotulo="Até o compasso" valor={ate} min={1} max={ultimo} aoMudar={(n) => {
                setAte(n);
                if (n < de) setDe(n);
              }} />
            </div>
          </fieldset>
          <fieldset>
            <legend>Tela</legend>
            <Caixa marcada={p.mostrarPartitura} aoMudar={(mostrarPartitura) => mudar({ mostrarPartitura })}>
              Mostrar a partitura
            </Caixa>
            {em3d && cabeViolino && (
              <Caixa marcada={p.violino} aoMudar={(violino) => mudar({ violino })}>
                Mostrar o violino com o lugar do dedo
              </Caixa>
            )}
            <Caixa marcada={p.elementosGrandes} aoMudar={(elementosGrandes) => mudar({ elementosGrandes })}>
              Notas maiores
            </Caixa>
            <Caixa marcada={p.reduzirEfeitos} aoMudar={(reduzirEfeitos) => mudar({ reduzirEfeitos })}>
              Reduzir brilho e animações
            </Caixa>
            <div className="par">
              <label>
                Pista
                <select value={em3d ? "3d" : "plana"} disabled={!suporta3d}
                  onChange={(e) => mudar({ pista: e.target.value as Preferencias["pista"] })}>
                  <option value="3d">Em 3D</option>
                  <option value="plana">Plana</option>
                </select>
              </label>
              {!em3d && (
                <label>
                  Direção
                  <select value={p.orientacao} onChange={(e) =>
                    mudar({ orientacao: e.target.value as Preferencias["orientacao"] })}>
                    <option value="automatica">Automática</option>
                    <option value="horizontal">Horizontal</option>
                    <option value="vertical">Vertical</option>
                  </select>
                </label>
              )}
              <CampoNumero rotulo="Afinação do Lá (Hz)" valor={p.a4} min={430} max={450}
                aoMudar={(a4) => mudar({ a4 })} />
            </div>
          </fieldset>
        </section>
      </aside>

      {paraGravar && (
        <aside id="gaveta-microfone" className={`gaveta${gaveta === "microfone" ? " aberta" : ""}`}
          aria-label="Gravar neste aparelho" inert={gaveta !== "microfone"}>
          <div className="cabecalho">
            <h2>Gravar neste aparelho</h2>
            <button type="button" className="secundario" onClick={() => setGaveta(null)}>Fechar</button>
          </div>
          <ComoGravar endereco={paraGravar} />
        </aside>
      )}

      {gravacao.resultado && !gravando && (
        <aside className={`gaveta resultado${gaveta === "resultado" ? " aberta" : ""}`}
          aria-label="Resultado da gravação" inert={gaveta !== "resultado"}>
          <button type="button" className="secundario recolher" onClick={() => setGaveta(null)}>Recolher →</button>
          <ResultadoGravacao resultado={gravacao.resultado} execucao={execucao} titulo={partitura.titulo}
            quintas={partitura.compassos[0]!.quintas} aoDescartar={gravacao.descartar}
            licao={licao ? <LicaoNoResultado {...licao} transposta={partitura.tom !== null} />
              : erroLicao && <p className="erro">Não consegui guardar este resultado no servidor.</p>}
            aoIr={(tempo) => {
              t.pausar();
              irPara(tempo);
            }} />
        </aside>
      )}
    </div>
  );
}

/** Nota do evento, inclusive quando ele é um prolongamento. */
function notaDoEvento(x: ReturnType<typeof criarExecucao>, indice: number) {
  const { inicio } = x.eventos[indice]!;
  const n = x.notas[indiceEm(x.notas, inicio)];
  return n && n.fim > inicio + 1e-6 ? n : null;
}

function inicioDoAndamento(p: Partitura, x: ReturnType<typeof criarExecucao>, k: number): number {
  let absoluto = 0;
  const { tick } = p.andamentos[k]!;
  for (let c = 0; c < p.compassos.length; c++) {
    const m = p.compassos[c]!;
    for (let i = 0; i < m.eventos.length; i++)
      if (absoluto + m.eventos[i]!.inicio >= tick)
        return x.eventos.find((e) => e.c === c && e.i === i)!.inicio;
    absoluto += m.duracao;
  }
  return Infinity;
}

function Caixa({ marcada, aoMudar, children }: {
  marcada: boolean; aoMudar: (v: boolean) => void; children: ReactNode;
}) {
  return (
    <label className="caixa">
      <input type="checkbox" checked={marcada} onChange={(e) => aoMudar(e.target.checked)} />
      {children}
    </label>
  );
}

function Deslizante({ rotulo, valor, min, max, passo, aoMudar }: {
  rotulo: string; valor: number; min: number; max: number; passo: number;
  aoMudar: (v: number) => void;
}) {
  return (
    <label>
      {rotulo}
      <input type="range" min={min} max={max} step={passo} value={valor}
        onChange={(e) => aoMudar(Number(e.target.value))} />
    </label>
  );
}
