/** Une microfone, gravação e avaliação ao treino. */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Execucao } from "../musica/execucao";
import { type Avaliacao, avaliar } from "./avaliacao";
import { Gravacao } from "./gravacao";
import { ErroMicrofone, type Microfone, abrirMicrofone } from "./microfone";
import type { Preferencias } from "./preferencias";
import type { Som } from "./som";
import type { useTreino } from "./useTreino";

/** O som das últimas notas ainda chega depois que a música para. */
const SOBRA = 0.5;
const INTERVALO_MS = 200;
/** 16 bits a 48 mil amostras por segundo: uns 90 MB. */
const MAXIMO_SEGUNDOS = 15 * 60;

export interface Resultado { avaliacao: Avaliacao; gravacao: Gravacao; endereco: string }
type Estado = "parada" | "abrindo" | "gravando" | "avaliando";
interface Tomada { som: Som; mic: Microfone; gravacao: Gravacao; tocouAte: number; comecou: boolean }

const esperar = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

export function useGravacao(
  execucao: Execucao, treino: ReturnType<typeof useTreino>, p: Preferencias, repetindo: boolean,
) {
  const [estado, setEstado] = useState<Estado>("parada");
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [aoVivo, setAoVivo] = useState<{ avaliacao: Avaliacao; midi: number | null; volume: number } | null>(null);
  const tomada = useRef<Tomada | null>(null);
  /** Muda quando a gravação em curso deixa de valer. */
  const vez = useRef(0);
  const { transporte, obterSom, tocar, pausar, tocando } = treino;
  const cliques = p.metronomo || p.contagem;

  const medir = useCallback((t: Tomada) => avaliar(
    execucao, transporte.passagens, t.gravacao.escutas, t.som.latencia() + t.mic.latencia, cliques,
  ), [execucao, transporte, cliques]);

  /** Desliga o microfone e devolve a melodia. */
  const soltar = useCallback(() => {
    const t = tomada.current;
    tomada.current = null;
    if (!t) return;
    t.mic.fechar();
    t.som.mudo = false;
  }, []);
  const preferencias = useRef(p);
  preferencias.current = p;

  const cancelar = useCallback(() => {
    vez.current++;
    tomada.current?.som.configurar(preferencias.current);
    soltar();
    setEstado("parada");
    setAoVivo(null);
  }, [soltar]);

  const descartar = useCallback(() => setResultado((r) => {
    if (r) URL.revokeObjectURL(r.endereco);
    return null;
  }), []);

  // Outra música ou outro tom: a gravação já não corresponde às notas da tela.
  useEffect(() => () => {
    cancelar();
    descartar();
  }, [execucao, cancelar, descartar]);

  const terminar = useCallback(async () => {
    const t = tomada.current;
    if (!t) return;
    const minha = vez.current;
    pausar();
    setEstado("avaliando");
    await esperar(SOBRA);
    if (vez.current !== minha || tomada.current !== t) return;
    const avaliacao = medir(t);
    soltar();
    t.som.configurar(preferencias.current);
    descartar();
    setResultado({ avaliacao, gravacao: t.gravacao, endereco: URL.createObjectURL(t.gravacao.wav()) });
    setAoVivo(null);
    setEstado("parada");
  }, [descartar, medir, pausar, soltar]);
  const terminarAgora = useRef(terminar);
  terminarAgora.current = terminar;

  const iniciar = useCallback(async () => {
    if (estado !== "parada") return;
    const minha = ++vez.current;
    pausar();
    setErro(null);
    setEstado("abrindo");
    const som = await obterSom();
    if (vez.current !== minha) return;
    if (!som) return setEstado("parada");
    try {
      const mic = await abrirMicrofone(som.ctx, (x, quando) => {
        const t = tomada.current;
        if (!t) return;
        if (transporte.tocando) t.tocouAte = quando;
        // Em pausa não grava: a conversa entre uma tentativa e outra não interessa.
        if (quando > t.tocouAte + SOBRA) return;
        t.gravacao.receber(x, quando);
        if (t.gravacao.segundos > MAXIMO_SEGUNDOS && transporte.tocando) void terminarAgora.current();
      }, () => {
        setErro("O microfone foi desligado durante a gravação. O que foi ouvido até ali está abaixo.");
        void terminarAgora.current();
      });
      if (vez.current !== minha) return mic.fechar();
      som.mudo = !preferencias.current.fones;
      som.configurar(preferencias.current);
      tomada.current = {
        som, mic, gravacao: new Gravacao(som.ctx.sampleRate, preferencias.current.a4),
        tocouAte: -Infinity, comecou: false,
      };
    } catch (e) {
      if (vez.current !== minha) return;
      setErro(e instanceof ErroMicrofone ? e.message : "Não consegui ligar o microfone.");
      return setEstado("parada");
    }
    transporte.passagens = [];
    descartar();
    setEstado("gravando");
    await tocar();
  }, [descartar, estado, obterSom, pausar, tocar, transporte]);

  /** Joga fora o que foi gravado e recomeça, com a contagem. */
  const regravar = useCallback(async (inicio: number) => {
    const t = tomada.current;
    if (!t) return;
    pausar();
    treino.irPara(inicio);
    transporte.passagens = [];
    t.gravacao = new Gravacao(t.som.ctx.sampleRate, preferencias.current.a4);
    t.comecou = false;
    setAoVivo(null);
    await tocar();
  }, [pausar, tocar, transporte, treino.irPara]);

  // Chegou ao fim da música: mostra o resultado sem precisar pedir.
  useEffect(() => {
    const t = tomada.current;
    if (estado !== "gravando" || !t) return;
    if (tocando) t.comecou = true;
    else if (t.comecou && !repetindo && transporte.posicao().tempo >= execucao.duracao - 0.01)
      void terminar();
  }, [estado, execucao, repetindo, terminar, tocando, transporte]);

  useEffect(() => {
    if (tomada.current) {
      tomada.current.som.mudo = !p.fones;
      tomada.current.som.configurar(p);
    }
  }, [p]);

  useEffect(() => {
    if (estado !== "gravando") return;
    const id = setInterval(() => {
      const t = tomada.current;
      if (!t || !transporte.tocando) return;
      setAoVivo({
        avaliacao: medir(t), midi: t.gravacao.escutas.at(-1)?.midi ?? null, volume: t.gravacao.volume,
      });
    }, INTERVALO_MS);
    return () => clearInterval(id);
  }, [estado, medir, transporte]);

  return {
    estado, erro, resultado, aoVivo, iniciar, terminar, regravar, descartar,
    avaliacao: aoVivo?.avaliacao ?? resultado?.avaliacao ?? null,
  };
}
