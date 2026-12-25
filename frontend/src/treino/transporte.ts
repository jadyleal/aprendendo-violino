/**
 * Relógio do treino. O tempo vem sempre do áudio; a tela só pergunta a posição.
 * Não conhece Web Audio: recebe uma Saida, o que permite testar sem som.
 */

import { type Execucao, type NivelPulso, indiceEm } from "../musica/execucao";

export interface Saida {
  /** Relógio de áudio, em segundos. */
  agora(): number;
  /** Atraso entre agendar e ouvir. */
  latencia(): number;
  nota(midi: number, inicio: number, fim: number): void;
  clique(inicio: number, nivel: NivelPulso, contagem: boolean): void;
  /** Cancela tudo o que foi agendado. */
  silenciar(): void;
}

export interface Trecho { inicio: number; fim: number }

/** Pedaço da música tocado sem interrupção: s0 soou em t0 e assim por diante, até t1. */
export interface Passagem { t0: number; t1: number; s0: number; velocidade: number }

export interface Posicao {
  /** Segundos no andamento escrito. */
  tempo: number;
  /** Tempo da contagem inicial (1, 2, 3…) ou nulo. */
  contagem: number | null;
  /** Durante a contagem, quanto já passou do tempo atual, de 0 a 1. */
  fase: number;
  terminou: boolean;
}

/** Faixa contínua do relógio de áudio que toca um pedaço da música. */
interface Faixa {
  t0: number;
  t1: number;
  s0: number;
  s1: number;
  proximaNota: number;
  proximoPulso: number;
  contagem: { pulso: number; total: number; agendados: number } | null;
}

/** Quanto agendar adiante: cobre atrasos do navegador sem prender comandos. */
export const HORIZONTE = 0.3;
const FOLGA_INICIAL = 0.08;
const EPS = 1e-6;

export class Transporte {
  private faixas: Faixa[] = [];
  private velocidade = 1;
  private loop: Trecho | null = null;
  private parado = 0;
  tocando = false;
  /** O que já tocou desde a última limpeza, para situar uma gravação na música. */
  passagens: Passagem[] = [];

  constructor(private execucao: Execucao, private saida: Saida) {}

  tocar(contagem: boolean) {
    if (this.tocando) return;
    let s = this.parado;
    if (this.loop) {
      if (s < this.loop.inicio - EPS || s >= this.loop.fim - EPS) s = this.loop.inicio;
    } else if (s >= this.execucao.duracao - EPS) s = 0;
    this.tocando = true;
    this.comecar(s, contagem);
  }

  pausar() {
    if (!this.tocando) return;
    this.parado = this.posicao().tempo;
    this.tocando = false;
    const agora = this.saida.agora();
    this.passagens = this.passagens.filter((p) => p.t0 < agora)
      .map((p) => ({ ...p, t1: Math.min(p.t1, agora) }));
    this.faixas = [];
    this.saida.silenciar();
  }

  irPara(s: number) {
    this.refazer(() => {
      this.parado = Math.max(0, Math.min(s, this.execucao.duracao));
    });
  }

  /** Mesma música em outro tom: os tempos são iguais e a posição se mantém. */
  definirExecucao(execucao: Execucao) {
    this.refazer(() => { this.execucao = execucao; });
  }

  definirVelocidade(v: number) {
    this.refazer(() => { this.velocidade = v; });
  }

  definirLoop(loop: Trecho | null) {
    this.refazer(() => { this.loop = loop; });
  }

  /** Aplica a mudança sem parar: cancela o agendado e retoma de onde está. */
  private refazer(mudar: () => void) {
    if (!this.tocando) return mudar();
    const emContagem = this.posicao().contagem !== null;
    this.pausar();
    mudar();
    this.tocar(emContagem);
  }

  private novaFaixa(t0: number, s0: number): Faixa {
    const { notas, pulsos, duracao } = this.execucao;
    const s1 = this.loop?.fim ?? duracao;
    const primeiro = pulsos.findIndex((p) => p.tempo >= s0 - EPS);
    const t1 = t0 + (s1 - s0) / this.velocidade;
    this.passagens.push({ t0, t1, s0, velocidade: this.velocidade });
    return {
      t0, t1, s0, s1, contagem: null,
      // Inclui a nota que já estava soando em s0.
      proximaNota: Math.max(0, indiceEm(notas, s0)),
      proximoPulso: primeiro < 0 ? pulsos.length : primeiro,
    };
  }

  private comecar(s: number, contagem: boolean) {
    let t = this.saida.agora() + FOLGA_INICIAL;
    this.faixas = [];
    if (contagem) {
      const c = this.execucao.compassos[Math.max(0, indiceEm(this.execucao.compassos, s))]!;
      const pulso = c.duracaoPulso / this.velocidade;
      const fim = t + pulso * c.pulsos;
      this.faixas.push({
        t0: t, t1: fim, s0: s, s1: s, proximaNota: 0, proximoPulso: 0,
        contagem: { pulso, total: c.pulsos, agendados: 0 },
      });
      t = fim;
    }
    this.faixas.push(this.novaFaixa(t, s));
    this.atualizar();
  }

  /** Agenda o que vem a seguir. Deve ser chamado com frequência durante a reprodução. */
  atualizar() {
    if (!this.tocando) return;
    const agora = this.saida.agora();
    const limite = agora + HORIZONTE;
    // Um loop muito curto pode precisar de várias faixas.
    while (this.loop && this.faixas.at(-1)!.t1 < limite)
      this.faixas.push(this.novaFaixa(this.faixas.at(-1)!.t1, this.loop.inicio));
    for (const f of this.faixas) if (f.t0 < limite) this.agendar(f, agora, limite);
    const visto = agora - this.saida.latencia();
    while (this.faixas.length > 1 && this.faixas[0]!.t1 < visto) this.faixas.shift();
    if (this.posicao().terminou) this.pausar();
  }

  private agendar(f: Faixa, agora: number, limite: number) {
    if (f.contagem) {
      const c = f.contagem;
      for (; c.agendados < c.total; c.agendados++) {
        const t = f.t0 + c.agendados * c.pulso;
        if (t >= limite) return;
        this.saida.clique(Math.max(t, agora), c.agendados === 0 ? "forte" : "pulso", true);
      }
      return;
    }
    const { notas, pulsos } = this.execucao;
    const real = (s: number) => f.t0 + (s - f.s0) / this.velocidade;
    for (; f.proximaNota < notas.length; f.proximaNota++) {
      const n = notas[f.proximaNota]!;
      const inicio = real(Math.max(n.inicio, f.s0));
      if (n.inicio >= f.s1 - EPS || inicio >= limite) break;
      const fim = real(Math.min(n.fim, f.s1));
      if (fim > Math.max(inicio, agora) + EPS) this.saida.nota(n.midi, Math.max(inicio, agora), fim);
    }
    for (; f.proximoPulso < pulsos.length; f.proximoPulso++) {
      const p = pulsos[f.proximoPulso]!;
      const t = real(p.tempo);
      if (p.tempo >= f.s1 - EPS || t >= limite) break;
      // Clique atrasado confunde mais do que ajuda.
      if (t >= agora - 0.02) this.saida.clique(Math.max(t, agora), p.nivel, false);
    }
  }

  /** O que está sendo ouvido neste instante. */
  posicao(): Posicao {
    if (!this.tocando || !this.faixas.length)
      return { tempo: this.parado, contagem: null, fase: 0, terminou: false };
    const t = this.saida.agora() - this.saida.latencia();
    const f = this.faixas.find((x) => t < x.t1) ?? this.faixas.at(-1)!;
    const decorrido = Math.max(0, t - f.t0);
    if (f.contagem) {
      const tempos = decorrido / f.contagem.pulso + EPS;
      const contagem = Math.min(f.contagem.total, Math.floor(tempos) + 1);
      return { tempo: f.s0, terminou: false, contagem, fase: Math.min(1, tempos - contagem + 1) };
    }
    return {
      tempo: Math.min(f.s1, f.s0 + decorrido * this.velocidade), contagem: null, fase: 0,
      terminou: !this.loop && t >= f.t1,
    };
  }
}
