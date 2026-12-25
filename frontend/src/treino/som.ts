/** Saída de som com Web Audio. O timbre é sintetizado, não uma gravação de violino. */

import { frequencia } from "../musica/alturas";
import type { NivelPulso } from "../musica/execucao";
import type { Preferencias } from "./preferencias";
import type { Saida } from "./transporte";

const ATAQUE = 0.03;
const SOLTURA = 0.06;
const CLIQUES: Record<NivelPulso, { hz: number; ganho: number }> = {
  forte: { hz: 1760, ganho: 0.9 },
  pulso: { hz: 1175, ganho: 0.6 },
  subdivisao: { hz: 880, ganho: 0.25 },
};

export class Som implements Saida {
  readonly ctx = new AudioContext({ latencyHint: "interactive" });
  private referencia = this.ctx.createGain();
  private metronomo = this.ctx.createGain();
  private subdivisao = this.ctx.createGain();
  private contagem = this.ctx.createGain();
  private ativos = new Set<{ ganho: GainNode; fontes: OscillatorNode[] }>();
  private a4 = 440;
  /** Cala a melodia: gravada pelo microfone, ela passaria por quem toca. */
  mudo = false;

  constructor(preferencias: Preferencias) {
    for (const g of [this.referencia, this.metronomo, this.contagem]) g.connect(this.ctx.destination);
    this.subdivisao.connect(this.metronomo);
    this.configurar(preferencias);
  }

  /** Precisa ser chamado a partir de um toque ou tecla. */
  ativar() {
    return this.ctx.resume();
  }

  fechar() {
    this.silenciar();
    void this.ctx.close();
  }

  configurar(p: Preferencias) {
    const t = this.ctx.currentTime;
    const definir = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.01);
    definir(this.referencia, p.referencia && !this.mudo ? p.volumeReferencia / 100 : 0);
    definir(this.metronomo, p.metronomo ? p.volumeMetronomo / 100 : 0);
    definir(this.subdivisao, p.subdivisoes ? 1 : 0);
    definir(this.contagem, p.volumeMetronomo / 100);
    this.a4 = p.a4;
  }

  agora() {
    return this.ctx.currentTime;
  }

  latencia() {
    // Nem todo navegador informa outputLatency; em Bluetooth ela é a maior parte.
    return this.ctx.outputLatency || this.ctx.baseLatency || 0;
  }

  nota(midi: number, inicio: number, fim: number) {
    const { ctx } = this;
    const hz = frequencia(midi, this.a4);
    const duracao = fim - inicio;
    const ataque = Math.min(ATAQUE, duracao / 4);
    const soltura = Math.min(SOLTURA, duracao / 4);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, inicio);
    envelope.gain.linearRampToValueAtTime(0.3, inicio + ataque);
    envelope.gain.setValueAtTime(0.3, fim - soltura);
    envelope.gain.linearRampToValueAtTime(0, fim);

    const filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.value = Math.min(6000, 1200 + hz * 3);
    const corda = ctx.createOscillator();
    corda.type = "sawtooth";
    corda.frequency.value = hz;
    corda.connect(filtro).connect(envelope).connect(this.referencia);

    // Vibrato leve, só depois que a nota se firma.
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.2;
    const profundidade = ctx.createGain();
    profundidade.gain.setValueAtTime(0, inicio);
    profundidade.gain.setValueAtTime(0, inicio + 0.25);
    profundidade.gain.linearRampToValueAtTime(hz * 0.004, inicio + 0.6);
    vibrato.connect(profundidade).connect(corda.frequency);
    this.iniciar(envelope, [corda, vibrato], inicio, fim);
  }

  clique(inicio: number, nivel: NivelPulso, contagem: boolean) {
    const { hz, ganho } = CLIQUES[nivel];
    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(ganho, inicio);
    envelope.gain.exponentialRampToValueAtTime(0.001, inicio + 0.05);
    const fonte = this.ctx.createOscillator();
    fonte.type = "square";
    fonte.frequency.value = hz;
    fonte.connect(envelope).connect(
      contagem ? this.contagem : nivel === "subdivisao" ? this.subdivisao : this.metronomo);
    this.iniciar(envelope, [fonte], inicio, inicio + 0.06);
  }

  private iniciar(ganho: GainNode, fontes: OscillatorNode[], inicio: number, fim: number) {
    const voz = { ganho, fontes };
    this.ativos.add(voz);
    for (const f of fontes) {
      f.start(inicio);
      f.stop(fim + 0.01);
    }
    fontes[0]!.onended = () => {
      ganho.disconnect();
      this.ativos.delete(voz);
    };
  }

  silenciar() {
    const t = this.ctx.currentTime;
    for (const { ganho, fontes } of this.ativos) {
      // Desce rápido em vez de cortar, para não estalar.
      ganho.gain.cancelAndHoldAtTime?.(t) ?? ganho.gain.cancelScheduledValues(t);
      ganho.gain.setTargetAtTime(0, t, 0.006);
      for (const f of fontes) f.stop(t + 0.04);
    }
    this.ativos.clear();
  }
}
