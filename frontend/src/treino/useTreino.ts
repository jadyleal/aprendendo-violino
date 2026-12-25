/** Une transporte, som e React. */

import { useCallback, useEffect, useRef, useState } from "react";
import { type Execucao, indiceEm } from "../musica/execucao";
import type { Preferencias } from "./preferencias";
import { Som } from "./som";
import { type Saida, type Trecho, Transporte } from "./transporte";

const INTERVALO_MS = 25;

/** Repassa ao som quando ele existir: o navegador só o permite depois de um toque. */
class SaidaTardia implements Saida {
  som: Som | null = null;
  agora = () => this.som?.agora() ?? 0;
  latencia = () => this.som?.latencia() ?? 0;
  nota: Saida["nota"] = (...a) => this.som?.nota(...a);
  clique: Saida["clique"] = (...a) => this.som?.clique(...a);
  silenciar = () => this.som?.silenciar();
}

export function useTreino(execucao: Execucao, p: Preferencias, loop: Trecho | null) {
  const saida = useRef<SaidaTardia>(null!);
  saida.current ??= new SaidaTardia();
  const transporte = useRef<Transporte>(null!);
  transporte.current ??= new Transporte(execucao, saida.current);
  const [tocando, setTocando] = useState(false);
  /** Índice em execucao.eventos do que está soando agora. */
  const [evento, setEvento] = useState(0);
  const [erroSom, setErroSom] = useState(false);
  /** Posição desenhada no passo a passo, que desliza até o alvo. */
  const deslize = useRef(0);
  const passo = p.modo === "passo";

  // Estável de propósito: se mudasse com a execução, trocar de tom pausaria a música.
  const eventos = useRef(execucao.eventos);
  eventos.current = execucao.eventos;
  const sincronizar = useCallback(() => {
    const { tempo } = transporte.current.posicao();
    setEvento(Math.max(0, indiceEm(eventos.current, tempo)));
    setTocando(transporte.current.tocando);
  }, []);

  useEffect(() => {
    saida.current.som?.configurar(p);
  }, [p]);
  useEffect(() => {
    transporte.current.definirExecucao(execucao);
  }, [execucao]);
  useEffect(() => {
    transporte.current.definirVelocidade(p.velocidade / 100);
  }, [p.velocidade]);
  useEffect(() => {
    transporte.current.definirLoop(loop);
    sincronizar();
  }, [loop, sincronizar]);
  useEffect(() => {
    transporte.current.pausar();
    sincronizar();
  }, [passo, sincronizar]);

  useEffect(() => {
    if (!tocando) return;
    const id = setInterval(() => {
      transporte.current.atualizar();
      sincronizar();
    }, INTERVALO_MS);
    return () => clearInterval(id);
  }, [tocando, sincronizar]);

  useEffect(() => {
    // Em segundo plano o navegador atrasa os temporizadores e o som falharia.
    const aoEsconder = () => {
      if (!document.hidden) return;
      transporte.current.pausar();
      sincronizar();
    };
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      document.removeEventListener("visibilitychange", aoEsconder);
      transporte.current.pausar();
      saida.current.som?.fechar();
      saida.current.som = null;
    };
  }, [sincronizar]);

  const ligarSom = useCallback(async () => {
    try {
      saida.current.som ??= new Som(p);
      await saida.current.som.ativar();
      setErroSom(false);
      return true;
    } catch {
      setErroSom(true);
      return false;
    }
  }, [p]);

  const pausar = useCallback(() => {
    transporte.current.pausar();
    sincronizar();
  }, [sincronizar]);

  const tocar = useCallback(async () => {
    if (transporte.current.tocando || !(await ligarSom())) return;
    transporte.current.tocar(p.contagem);
    sincronizar();
  }, [ligarSom, p.contagem, sincronizar]);

  const alternar = useCallback(async () => {
    if (transporte.current.tocando) return pausar();
    await tocar();
  }, [pausar, tocar]);

  /** Som já ligado, para a gravação usar o mesmo relógio; nulo se o navegador não deixou. */
  const obterSom = useCallback(async () => (await ligarSom()) ? saida.current.som : null, [ligarSom]);

  const irPara = useCallback((tempo: number) => {
    transporte.current.irPara(tempo);
    sincronizar();
  }, [sincronizar]);

  /** Passo a passo: vai à nota vizinha, dentro do trecho repetido, e a toca. */
  const passar = useCallback(async (direcao: 1 | -1) => {
    const { notas } = execucao;
    if (!notas.length) return;
    const dentro = (t: number) => !loop || (t >= loop.inicio - 1e-6 && t < loop.fim - 1e-6);
    const possiveis = notas.filter((n) => dentro(n.inicio));
    if (!possiveis.length) return;
    const agora = transporte.current.posicao().tempo;
    let alvo = direcao === 1
      ? possiveis.find((n) => n.inicio > agora + 1e-6)
      : possiveis.filter((n) => n.inicio < agora - 1e-6).at(-1);
    if (!alvo) {
      if (!loop) return;
      alvo = direcao === 1 ? possiveis[0]! : possiveis.at(-1)!;
    }
    irPara(alvo.inicio);
    if (!(await ligarSom())) return;
    const { som } = saida.current;
    if (!som) return;
    som.silenciar();
    const inicio = som.agora() + 0.02;
    som.nota(alvo.midi, inicio, inicio + Math.min(2, (alvo.fim - alvo.inicio) / (p.velocidade / 100)));
  }, [execucao, irPara, ligarSom, loop, p.velocidade]);

  /** Chamado pela pista a cada quadro. */
  const lerPosicao = useCallback(() => {
    const pos = transporte.current.posicao();
    const distancia = pos.tempo - deslize.current;
    deslize.current = !passo || p.reduzirEfeitos || Math.abs(distancia) < 0.002
      ? pos.tempo : deslize.current + distancia * 0.25;
    return { tempo: deslize.current, contagem: pos.contagem, fase: pos.fase, real: pos.tempo };
  }, [passo, p.reduzirEfeitos]);

  return {
    tocando, evento, erroSom, alternar, tocar, pausar, irPara, passar, lerPosicao, obterSom,
    transporte: transporte.current,
  };
}
