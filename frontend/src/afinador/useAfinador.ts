/** Liga o microfone ao medidor e guarda o que já foi afinado nesta visita. */

import { useCallback, useEffect, useRef, useState } from "react";
import { frequencia } from "../musica/alturas";
import { volume } from "../treino/afinador";
import { ErroMicrofone, type Microfone, abrirMicrofone } from "../treino/microfone";
import { type Leitura, Medidor, SOLTAS, TOLERANCIA } from "./afinacao";

/** Abaixo do som mais grave que o medidor procura. */
const CORTE_HZ = 80;
/** Blocos por leitura: uns 21 ms. */
const BLOCOS = 2;
/** O último valor continua na tela por este tempo depois que a corda se cala. */
const LEMBRAR_MS = 3000;
const TOM_S = 4;
/** Resto do som de referência na sala e no caminho até o microfone. */
const ECO_S = 0.5;

export interface Escuta { leitura: Leitura; soando: boolean; volume: number }

export function useAfinador(a4: number, fixa: number | null) {
  const [estado, setEstado] = useState<"desligado" | "abrindo" | "ligado">("desligado");
  const [erro, setErro] = useState<string | null>(null);
  const [escuta, setEscuta] = useState<Escuta | null>(null);
  const [afinadas, setAfinadas] = useState<number[]>([]);
  const [tom, setTom] = useState<number | null>(null);
  const contexto = useRef<AudioContext | null>(null);
  const mic = useRef<Microfone | null>(null);
  const medidor = useRef<Medidor | null>(null);
  const pararTom = useRef<(() => void) | null>(null);
  /** Até esta hora do relógio de áudio, o microfone ouviria o próprio aplicativo. */
  const surdoAte = useRef(0);
  const vez = useRef(0);
  const opcoes = useRef({ a4, fixa });
  opcoes.current = { a4, fixa };

  const obterContexto = () => (contexto.current ??= new AudioContext({ latencyHint: "interactive" }));

  const desligar = useCallback(() => {
    vez.current++;
    mic.current?.fechar();
    mic.current = null;
    setEstado("desligado");
    setEscuta(null);
  }, []);

  const ligar = useCallback(async () => {
    const minha = ++vez.current;
    setErro(null);
    setEstado("abrindo");
    const ctx = obterContexto();
    const m = (medidor.current = new Medidor(ctx.sampleRate));
    let blocos: Float32Array[] = [];
    let ultima = 0;
    const receber = (x: Float32Array, t: number) => {
      if (vez.current !== minha) return;
      if (t < surdoAte.current) {
        blocos = [];
        m.limpar();
        return;
      }
      blocos.push(x);
      if (blocos.length < BLOCOS) return;
      const junto = new Float32Array(blocos.reduce((n, b) => n + b.length, 0));
      blocos.reduce((n, b) => (junto.set(b, n), n + b.length), 0);
      blocos = [];
      const leitura = m.receber(junto, t, opcoes.current.a4, opcoes.current.fixa);
      if (!leitura) {
        setEscuta((e) => (!e ? e : performance.now() - ultima > LEMBRAR_MS ? null : e.soando ? { ...e, soando: false, volume: 0 } : e));
        return;
      }
      ultima = performance.now();
      setEscuta({ leitura, soando: true, volume: volume(junto) });
      const { corda, desvio, firme, outra } = leitura;
      if (outra !== null) return;
      // A marca cai se a corda sair do lugar: apertar uma corda afrouxa as outras.
      if (firme) setAfinadas((a) => (a.includes(corda) ? a : [...a, corda]));
      else if (Math.abs(desvio) > 2 * TOLERANCIA) setAfinadas((a) => (a.includes(corda) ? a.filter((k) => k !== corda) : a));
    };
    try {
      await ctx.resume();
      const novo = await abrirMicrofone(ctx, receber, () => {
        if (vez.current !== minha) return;
        desligar();
        setErro("O microfone foi desligado ou desconectado.");
      }, CORTE_HZ);
      if (vez.current !== minha) return novo.fechar();
      mic.current = novo;
      setEstado("ligado");
    } catch (e) {
      if (vez.current !== minha) return;
      desligar();
      setErro(e instanceof ErroMicrofone ? e.message : "Não consegui ligar o microfone.");
    }
  }, [desligar]);

  /** Som contínuo e sem vibrato, para afinar de ouvido. De novo na mesma corda, para. */
  const tocarTom = useCallback((corda: number) => {
    const tocando = pararTom.current;
    tocando?.();
    if (tocando && tom === corda) return;
    const ctx = obterContexto();
    void ctx.resume();
    const hz = frequencia(SOLTAS[corda]!, opcoes.current.a4);
    const [t, saida, filtro, fonte] = [ctx.currentTime, ctx.createGain(), ctx.createBiquadFilter(), ctx.createOscillator()];
    filtro.type = "lowpass";
    filtro.frequency.value = 1200 + hz * 3;
    fonte.type = "sawtooth";
    fonte.frequency.value = hz;
    saida.gain.setValueAtTime(0, t);
    saida.gain.linearRampToValueAtTime(0.2, t + 0.05);
    saida.gain.setValueAtTime(0.2, t + TOM_S - 0.15);
    saida.gain.linearRampToValueAtTime(0, t + TOM_S);
    fonte.connect(filtro).connect(saida).connect(ctx.destination);
    fonte.start(t);
    fonte.stop(t + TOM_S);
    surdoAte.current = t + TOM_S + ECO_S;
    setTom(corda);
    setEscuta(null);
    const acabar = () => {
      if (pararTom.current !== parar) return;
      pararTom.current = null;
      setTom(null);
    };
    const parar = () => {
      const agora = ctx.currentTime;
      saida.gain.cancelScheduledValues(agora);
      saida.gain.setTargetAtTime(0, agora, 0.02);
      fonte.stop(agora + 0.12);
      surdoAte.current = agora + 0.12 + ECO_S;
      acabar();
    };
    fonte.onended = () => {
      saida.disconnect();
      acabar();
    };
    pararTom.current = parar;
  }, [tom]);

  // Outra corda escolhida ou outro Lá: a leitura antiga já não vale.
  useEffect(() => {
    medidor.current?.limpar();
    setEscuta(null);
  }, [a4, fixa]);
  useEffect(() => {
    setAfinadas([]);
    pararTom.current?.();
  }, [a4]);
  useEffect(() => () => {
    vez.current++;
    mic.current?.fechar();
    mic.current = null;
    void contexto.current?.close();
    contexto.current = null;
  }, []);

  return { estado, erro, escuta, afinadas, tom, ligar, desligar, tocarTom };
}
