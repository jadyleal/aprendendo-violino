/** Guarda o som do microfone em 16 bits e o analisa à medida que chega. */

import { detectarHz, hzParaMidi, tamanhoDaJanela, volume } from "./afinador";
import type { Escuta } from "./avaliacao";

export class Gravacao {
  readonly escutas: Escuta[] = [];
  /** Volume do último pedaço e o maior até agora, de 0 a 1. */
  volume = 0;
  maximo = 0;
  private pedacos: { t: number; som: Int16Array<ArrayBuffer> }[] = [];
  private amostras = 0;
  private janela: Float32Array;

  constructor(readonly taxa: number, private a4: number) {
    this.janela = new Float32Array(tamanhoDaJanela(taxa));
  }

  /** @param t Instante da primeira amostra, no relógio de áudio. */
  receber(x: Float32Array, t: number) {
    const n = this.janela.length;
    if (x.length >= n) this.janela.set(x.subarray(x.length - n));
    else {
      this.janela.copyWithin(0, x.length);
      this.janela.set(x, n - x.length);
    }
    this.amostras += x.length;
    this.volume = volume(x);
    this.maximo = Math.max(this.maximo, this.volume);
    const hz = detectarHz(this.janela, this.taxa);
    this.escutas.push({
      // A medida vale para o meio da janela.
      t: t + (x.length - n / 2) / this.taxa, midi: hz === null ? null : hzParaMidi(hz, this.a4),
    });
    this.pedacos.push({
      t, som: Int16Array.from(x, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)),
    });
  }

  get segundos() {
    return this.amostras / this.taxa;
  }

  /** Onde, no arquivo, está um instante do relógio de áudio. As pausas não foram gravadas. */
  posicaoNoArquivo(t: number): number {
    let amostras = 0;
    for (const p of this.pedacos) {
      if (t < p.t + p.som.length / this.taxa)
        return (amostras + Math.max(0, t - p.t) * this.taxa) / this.taxa;
      amostras += p.som.length;
    }
    return amostras / this.taxa;
  }

  /** Arquivo .wav, um canal. */
  wav(): Blob {
    const bytes = this.pedacos.reduce((s, p) => s + p.som.byteLength, 0);
    const c = new DataView(new ArrayBuffer(44));
    const texto = (onde: number, s: string) =>
      [...s].forEach((l, k) => c.setUint8(onde + k, l.charCodeAt(0)));
    texto(0, "RIFF");
    c.setUint32(4, 36 + bytes, true);
    texto(8, "WAVEfmt ");
    c.setUint32(16, 16, true);
    c.setUint16(20, 1, true);
    c.setUint16(22, 1, true);
    c.setUint32(24, this.taxa, true);
    c.setUint32(28, this.taxa * 2, true);
    c.setUint16(32, 2, true);
    c.setUint16(34, 16, true);
    texto(36, "data");
    c.setUint32(40, bytes, true);
    return new Blob([c, ...this.pedacos.map((p) => p.som)], { type: "audio/wav" });
  }
}
