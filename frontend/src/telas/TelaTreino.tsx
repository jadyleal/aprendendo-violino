import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lerRetomada } from "../api";
import { CampoNumero } from "../componentes/CampoNumero";
import { Pauta } from "../componentes/Pauta";
import { nomeAltura } from "../musica/alturas";
import { descreverDigitacao, digitar } from "../musica/digitacao";
import { criarExecucao, indiceEm } from "../musica/execucao";
import type { Partitura } from "../musica/tipos";
import { useMidia } from "../midia";
import { Pista } from "../treino/Pista";
import { type Preferencias, usePreferencias } from "../treino/preferencias";
import { useSessao } from "../treino/sessao";
import { useTreino } from "../treino/useTreino";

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
  const retrato = useMidia(RETRATO);
  const vertical = p.orientacao === "automatica" ? retrato : p.orientacao === "vertical";
  const passo = p.modo === "passo";

  const evento = execucao.eventos[t.evento]!;
  const nota = notaDoEvento(execucao, t.evento);
  const proxima = execucao.notas[indiceEm(execucao.notas, evento.inicio) + 1];
  const bpm = partitura.andamentos.filter((_, k) =>
    k === 0 || inicioDoAndamento(partitura, execucao, k) <= evento.inicio + 1e-6).at(-1)!.bpm;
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
    irPara(loop?.inicio ?? 0);
  }, [irPara, loop]);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const alvo = e.target as HTMLElement;
      if (alvo.closest?.("input, select, textarea")) return;
      // Espaço em um botão com foco já o aciona.
      if (e.key === " " && alvo.closest?.("button, a, summary")) return;
      const acao = {
        " ": principal, ArrowRight: () => avancar(1), ArrowLeft: () => avancar(-1), Home: recomecar,
      }[e.key];
      if (!acao) return;
      e.preventDefault();
      acao();
    }
    addEventListener("keydown", aoTeclar);
    return () => removeEventListener("keydown", aoTeclar);
  }, [principal, avancar, recomecar]);

  return (
    <div className="treino">
      <nav><a href={`#/partitura/${partitura.id}`}>← {partitura.titulo}</a></nav>
      <h1 className="so-leitor">Treino: {partitura.titulo}</h1>

      <div className="agora">
        <p>
          <span className="suave">{nota ? "Nota" : "Pausa"}</span>{" "}
          <strong>{nota ? nomeAltura(nota.altura) : "—"}</strong>{" "}
          {nota && (nota.digitada?.digitacao
            ? `${descreverDigitacao(nota.digitada.digitacao)}${
              nota.digitada.digitacao.posicao === 1 ? ", 1ª posição" : ""}` : "sem digitação")}
        </p>
        <p className="suave">
          Compasso {evento.c + 1} de {ultimo}
          {proxima && ` · Próxima: ${nomeAltura(proxima.altura)}`}
        </p>
      </div>

      <Pista execucao={execucao} vertical={vertical} aoTocar={principal} lerQuadro={() => {
        const pos = t.lerPosicao();
        return {
          tempo: pos.tempo, contagem: pos.contagem, vertical, loop, grande: p.elementosGrandes,
          efeitos: !p.reduzirEfeitos,
          atual: passo ? indiceEm(execucao.notas, pos.real) : null,
        };
      }} />

      <div className="transporte">
        <button type="button" className="secundario" onClick={recomecar} title="Home">Recomeçar</button>
        <button type="button" className="secundario" onClick={() => avancar(-1)} title="Seta ←">
          {passo ? "← Nota" : "← Compasso"}
        </button>
        <button type="button" className="principal" onClick={principal} title="Espaço">
          {passo ? "Próxima nota" : t.tocando ? "Pausar" : "Tocar"}
        </button>
        {!passo && (
          <button type="button" className="secundario" onClick={() => avancar(1)} title="Seta →">
            Compasso →
          </button>
        )}
      </div>
      {retomado !== null && !t.tocando && evento.c === retomado && (
        <p className="suave" role="status">
          Continuando do compasso {retomado + 1}, onde você parou. Use Recomeçar para voltar ao início.
        </p>
      )}
      {falhou && <p className="erro">O tempo deste treino ainda não foi salvo. Vou tentar de novo.</p>}
      {t.erroSom && <p className="erro" role="alert">O navegador não liberou o som. Toque de novo.</p>}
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

      {p.mostrarPartitura && (
        <Pauta conteudo={partitura} digitacoes={digitacoes} selecao={evento} compacta
          aoSelecionar={({ c, i }) =>
            irPara(execucao.eventos.find((e) => e.c === c && e.i === i)!.inicio)} />
      )}

      <section className="painel controles" aria-label="Controles do treino">
        <fieldset>
          <legend>Modo</legend>
          <div className="opcoes">
            {([["continuo", "Contínuo"], ["passo", "Passo a passo"]] as const).map(([modo, nome]) => (
              <button key={modo} type="button" className="secundario" aria-pressed={p.modo === modo}
                onClick={() => mudar({ modo })}>{nome}</button>
            ))}
          </div>
          {passo && <p className="suave">Toque a nota no violino e avance quando quiser. O aplicativo não ouve você.</p>}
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
          <legend>Metrônomo</legend>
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
          <Caixa marcada={p.elementosGrandes} aoMudar={(elementosGrandes) => mudar({ elementosGrandes })}>
            Notas maiores
          </Caixa>
          <Caixa marcada={p.reduzirEfeitos} aoMudar={(reduzirEfeitos) => mudar({ reduzirEfeitos })}>
            Reduzir brilho e animações
          </Caixa>
          <div className="par">
            <label>
              Pista
              <select value={p.orientacao} onChange={(e) =>
                mudar({ orientacao: e.target.value as Preferencias["orientacao"] })}>
                <option value="automatica">Automática</option>
                <option value="horizontal">Horizontal</option>
                <option value="vertical">Vertical</option>
              </select>
            </label>
            <CampoNumero rotulo="Afinação do Lá (Hz)" valor={p.a4} min={430} max={450}
              aoMudar={(a4) => mudar({ a4 })} />
          </div>
        </fieldset>
      </section>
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
