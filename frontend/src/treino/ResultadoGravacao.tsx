import { type ReactNode, useRef } from "react";
import { nomeAltura, nomeDoMidi } from "../musica/alturas";
import type { Execucao } from "../musica/execucao";
import { type Situacao, type Veredito, contar } from "./avaliacao";
import { contarSequencia, estrelas } from "./recompensas";
import type { Resultado } from "./useGravacao";

export const SITUACOES: Record<Situacao, { nome: string; sinal: string; cor: string }> = {
  certa: { nome: "certas", sinal: "✓", cor: "#3ddc84" },
  desafinada: { nome: "desafinadas", sinal: "≈", cor: "#ffd84a" },
  "fora-do-tempo": { nome: "fora do tempo", sinal: "↔", cor: "#ffd84a" },
  errada: { nome: "erradas", sinal: "✗", cor: "#ff8095" },
  ausente: { nome: "não ouvidas", sinal: "–", cor: "#ff8095" },
  incerta: { nome: "sem certeza", sinal: "?", cor: "#aab1d6" },
};
/** Mais baixo que isto, o microfone mal ouviu. */
const VOLUME_BAIXO = 0.01;

function explicar(v: Veredito, quintas: number): string {
  switch (v.situacao) {
    case "errada": return `ouvi ${nomeDoMidi(v.ouvida!, quintas)}`;
    case "ausente": return "não ouvi a nota";
    case "desafinada":
      return `${Math.abs(v.cents!)} centésimos ${v.cents! > 0 ? "acima (alta)" : "abaixo (baixa)"}`;
    case "fora-do-tempo":
      return `entrou ${Math.abs(v.atraso!).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} s ${
        v.atraso! > 0 ? "depois" : "antes"}`;
    case "incerta": return "não deu para medir com segurança";
    default: return "certa";
  }
}

export function ResultadoGravacao({ resultado, execucao, quintas, titulo, licao, aoIr, aoDescartar }: {
  resultado: Resultado; execucao: Execucao; quintas: number; titulo: string;
  /** O que esta gravação valeu na trilha do método. */
  licao?: ReactNode;
  aoIr: (tempo: number) => void; aoDescartar: () => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const { avaliacao, gravacao, endereco } = resultado;
  const n = contar(avaliacao);
  const aRever = [...avaliacao.notas].filter(([, v]) => v.situacao !== "certa").sort(([a], [b]) => a - b);
  const { desvioGeral } = avaliacao;
  const premio = estrelas(avaliacao);
  const { maior } = contarSequencia(avaliacao);

  function ouvir(k: number, v: Veredito) {
    aoIr(execucao.notas[k]!.inicio);
    if (!audio.current) return;
    audio.current.currentTime = Math.max(0, gravacao.posicaoNoArquivo(v.inicio) - 0.4);
    void audio.current.play();
  }

  return (
    <section className="painel resultado-gravacao" aria-labelledby="titulo-resultado">
      <h2 id="titulo-resultado">Sua gravação</h2>
      {premio !== null && (
        <p className="estrelas-premio" role="img" aria-label={`${premio} de 3 estrelas`}>
          {[1, 2, 3].map((k) => <span key={k} className={k <= premio ? "ganha" : ""}>★</span>)}
        </p>
      )}
      {n.julgadas > 0 ? (
        <p className="placar" role="status">
          <strong>{n.certa}</strong> de {n.julgadas} {n.julgadas === 1 ? "nota certa" : "notas certas"}
          <span className="suave"> · {Math.round((100 * n.certa) / n.julgadas)}%</span>
        </p>
      ) : (
        <p role="status">Nenhuma nota inteira pôde ser avaliada. Grave um trecho mais longo.</p>
      )}
      {maior >= 3 && <p>Maior sequência: <strong>{maior} notas certas seguidas</strong></p>}
      {licao}
      <ul className="situacoes">
        {(Object.keys(SITUACOES) as Situacao[]).filter((s) => n[s] > 0).map((s) => (
          <li key={s} style={{ borderColor: SITUACOES[s].cor }}>
            <b style={{ color: SITUACOES[s].cor }}>{SITUACOES[s].sinal} {n[s]}</b> {SITUACOES[s].nome}
          </li>
        ))}
      </ul>
      {gravacao.maximo < VOLUME_BAIXO && (
        <p className="erro">O som chegou muito baixo. Aproxime o microfone do violino e grave de novo.</p>
      )}
      {desvioGeral !== null && Math.abs(desvioGeral) >= 15 && (
        <p>
          No geral, as notas ficaram {Math.abs(desvioGeral)} centésimos {desvioGeral > 0 ? "altas" : "baixas"}.
          Confira a afinação das cordas soltas antes de corrigir os dedos.
        </p>
      )}
      <audio ref={audio} controls src={endereco} aria-label="Sua gravação" />
      {aRever.length > 0 && (
        <>
          <h3>Para rever</h3>
          <p className="suave">Toque em uma nota para ouvir como saiu e ir até ela na música.</p>
          <ul className="rever">
            {aRever.map(([k, v]) => {
              const nota = execucao.notas[k]!;
              return (
                <li key={k}>
                  <button type="button" className="secundario" onClick={() => ouvir(k, v)}
                    style={{ borderColor: SITUACOES[v.situacao].cor }}>
                    <b style={{ color: SITUACOES[v.situacao].cor }} aria-hidden="true">
                      {SITUACOES[v.situacao].sinal}
                    </b>
                    <span>Compasso {nota.c + 1}: <strong>{nomeAltura(nota.altura)}</strong>, {explicar(v, quintas)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <details>
        <summary>Como o aplicativo avalia</summary>
        <p className="suave">
          Ele mede a altura do som e o momento em que cada nota começa. Até 30 centésimos de diferença,
          a nota conta como afinada; até 0,12 s, no tempo. O atraso do aparelho é descontado. Em notas
          repetidas, ele confere a altura, mas não se você as separou. Notas rápidas demais ou confusas
          ficam “sem certeza” e fora da conta. As estrelas vêm com 60%, 80% e 95% de notas certas. Não avalia arco, som nem postura.
        </p>
      </details>
      <div className="acoes">
        <a className="botao secundario" href={endereco} download={`${titulo.replace(/[\\/:*?"<>|]/g, "")}.wav`}>
          Salvar o som
        </a>
        <button type="button" className="secundario" onClick={aoDescartar}>Fechar resultado</button>
      </div>
      <p className="suave">A gravação fica só nesta tela. Para guardá-la, use “Salvar o som”.</p>
    </section>
  );
}
