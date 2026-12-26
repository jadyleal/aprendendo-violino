/** Descobre a altura de um trecho de som de uma nota só (método de McLeod, NSDF). */

/** Um pouco abaixo do Sol3 e acima do Mi7. */
const HZ_MIN = 180;
const HZ_MAX = 2800;
/** Quanto o som precisa se repetir para ser nota, e não ruído. */
const CLAREZA_MIN = 0.85;
/** Abaixo disto é silêncio ou ruído de fundo. */
export const VOLUME_MIN = 0.003;
/** O primeiro pico quase tão alto quanto o maior é o período; os outros são múltiplos dele. */
const PICO = 0.92;

/** Amostras por análise: uns 43 ms, oito ciclos do Sol3. */
export const tamanhoDaJanela = (taxa: number) => Math.round(taxa * 0.0427);

export function volume(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

/** Frequência em Hz, ou nulo quando não há uma nota clara. */
export function detectarHz(x: Float32Array, taxa: number, hzMin = HZ_MIN, hzMax = HZ_MAX): number | null {
  if (volume(x) < VOLUME_MIN) return null;
  const n = x.length;
  const menor = Math.max(2, Math.floor(taxa / hzMax));
  const maior = Math.min(Math.ceil(taxa / hzMin), n >> 1);
  const nsdf = new Float32Array(maior + 2);
  // Energia das duas partes comparadas, atualizada a cada atraso.
  let energia = 0;
  for (const v of x) energia += 2 * v * v;
  for (let atraso = 0; atraso <= maior + 1; atraso++) {
    if (atraso) energia -= x[atraso - 1]! ** 2 + x[n - atraso]! ** 2;
    let soma = 0;
    for (let j = 0; j + atraso < n; j++) soma += x[j]! * x[j + atraso]!;
    nsdf[atraso] = energia > 0 ? (2 * soma) / energia : 0;
  }
  // Um pico por trecho positivo, depois que a curva desce do atraso zero.
  const picos: number[] = [];
  let k = 1;
  while (k <= maior && nsdf[k]! > 0) k++;
  for (let melhor = 0; k <= maior; k++) {
    const v = nsdf[k]!;
    if (v > 0 && k >= menor && v >= nsdf[k - 1]! && v > nsdf[k + 1]! && (!melhor || v > nsdf[melhor]!))
      melhor = k;
    if (melhor && (v <= 0 || k === maior)) {
      picos.push(melhor);
      melhor = 0;
    }
  }
  if (!picos.length) return null;
  const maximo = Math.max(...picos.map((p) => nsdf[p]!));
  if (maximo < CLAREZA_MIN) return null;
  const p = picos.find((q) => nsdf[q]! >= PICO * maximo)!;
  // Parábola pelos três pontos: a nota aguda tem poucas amostras por ciclo.
  const [a, b, c] = [nsdf[p - 1]!, nsdf[p]!, nsdf[p + 1]!];
  const curva = a - 2 * b + c;
  return taxa / (p + (curva ? (a - c) / (2 * curva) : 0));
}

/** Nota em número MIDI, com a parte quebrada: 69,1 é um Lá4 dez centésimos alto. */
export const hzParaMidi = (hz: number, a4: number) => 69 + 12 * Math.log2(hz / a4);
