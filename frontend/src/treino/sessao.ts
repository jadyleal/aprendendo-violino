/** Mede o tempo de treino e o envia ao servidor. */

import { useCallback, useEffect, useRef, useState } from "react";
import { type DadosSessao, salvarSessao } from "../api";

const MINIMO_MS = 5000;
const INTERVALO_MS = 15000;
/** No passo a passo, uma espera maior que esta conta como distração. */
const MAXIMO_ENTRE_PASSOS_MS = 15000;
/** Depois de tanto tempo parado, voltar a tocar é outro treino. */
const NOVA_SESSAO_MS = 30 * 60000;

/** Soma só o tempo em que houve treino. Recebe o relógio, em milissegundos. */
export class Cronometro {
  total = 0;
  private desde: number | null = null;
  private ultimoPasso: number | null = null;
  private ultimaAtividade: number | null = null;

  /** Chamar ao tocar, ao pausar e periodicamente enquanto toca. */
  marcar(agora: number, tocando: boolean) {
    if (this.desde !== null) {
      this.total += agora - this.desde;
      this.ultimaAtividade = agora;
    }
    this.desde = tocando ? agora : null;
    if (tocando) this.ultimoPasso = null;
  }

  /** Soma o que correu até agora, sem mudar o estado. */
  atualizar(agora: number) {
    if (this.desde !== null) this.marcar(agora, true);
  }

  passo(agora: number) {
    if (this.ultimoPasso !== null)
      this.total += Math.min(agora - this.ultimoPasso, MAXIMO_ENTRE_PASSOS_MS);
    this.ultimoPasso = agora;
    this.ultimaAtividade = agora;
  }

  expirou(agora: number): boolean {
    return this.desde === null && this.ultimaAtividade !== null
      && agora - this.ultimaAtividade > NOVA_SESSAO_MS;
  }
}

/** crypto.randomUUID não existe em HTTP pela rede, que é o caso do celular. */
const novoId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  (b) => b.toString(16).padStart(2, "0")).join("");

export function useSessao(tocando: boolean, dados: Omit<DadosSessao, "segundos">) {
  const [falhou, setFalhou] = useState(false);
  const atual = useRef(dados);
  atual.current = dados;
  const sessao = useRef<{ id: string; tempo: Cronometro; enviado: number; quando: number }>(null!);
  sessao.current ??= { id: novoId(), tempo: new Cronometro(), enviado: 0, quando: 0 };

  const enviar = useCallback(() => {
    const s = sessao.current;
    s.tempo.atualizar(performance.now());
    if (s.tempo.total < MINIMO_MS || s.tempo.total === s.enviado) return;
    const total = s.tempo.total;
    s.enviado = total;
    s.quando = performance.now();
    salvarSessao(s.id, { ...atual.current, segundos: Math.round(total / 1000) }).then(
      () => setFalhou(false),
      () => {
        s.enviado = 0; // Tenta de novo no próximo envio.
        setFalhou(true);
      });
  }, []);

  const renovar = useCallback(() => {
    if (!sessao.current.tempo.expirou(performance.now())) return;
    enviar();
    sessao.current = { id: novoId(), tempo: new Cronometro(), enviado: 0, quando: 0 };
  }, [enviar]);

  useEffect(() => {
    if (!tocando) return;
    renovar();
    const marcar = (segue: boolean) => {
      sessao.current.tempo.marcar(performance.now(), segue);
      enviar();
    };
    marcar(true);
    const id = setInterval(() => marcar(true), INTERVALO_MS);
    return () => {
      clearInterval(id);
      marcar(false);
    };
  }, [tocando, enviar, renovar]);

  useEffect(() => {
    // O transporte já pausa ao esconder; aqui ficam os passos ainda não enviados.
    const aoEsconder = () => document.hidden && enviar();
    document.addEventListener("visibilitychange", aoEsconder);
    addEventListener("pagehide", enviar);
    return () => {
      document.removeEventListener("visibilitychange", aoEsconder);
      removeEventListener("pagehide", enviar);
      enviar();
    };
  }, [enviar]);

  const registrarPasso = useCallback(() => {
    renovar();
    sessao.current.tempo.passo(performance.now());
    if (performance.now() - sessao.current.quando > INTERVALO_MS) enviar();
  }, [enviar, renovar]);

  return { registrarPasso, falhou };
}
