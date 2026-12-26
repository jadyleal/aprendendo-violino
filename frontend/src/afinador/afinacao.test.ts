import { expect, test } from "vitest";
import { frequencia } from "../musica/alturas";
import { type Leitura, Medidor, SOLTAS, aconselhar, lerAltura } from "./afinacao";

const BLOCO = 1024;
/** Corda beliscada: harmônicos que somem com o tempo e, no começo, um pouco mais aguda. */
function corda(m: number, segundos: number, taxa: number, { a4 = 440, fundamental = 1, ruido = 0, ataque = 0 } = {}) {
  let [fase, acaso] = [0, 1];
  return Float32Array.from({ length: Math.round(segundos * taxa) }, (_, i) => {
    const t = i / taxa;
    fase += (2 * Math.PI * frequencia(m + ataque * Math.exp(-t * 25), a4)) / taxa;
    let s = 0;
    for (let h = 1; h <= 8; h++) s += ((h === 1 ? fundamental : 1) / h) * Math.exp(-t * (0.6 + h * 0.3)) * Math.sin(fase * h + h);
    acaso = (acaso * 48271) % 2147483647;
    return 0.1 * s + ruido * (acaso / 1073741823.5 - 1);
  });
}
function medir(x: Float32Array, taxa: number, a4 = 440, fixa: number | null = null, m = new Medidor(taxa), inicio = 0) {
  const lidas: (Leitura & { t: number })[] = [];
  for (let i = 0; i + BLOCO <= x.length; i += BLOCO) {
    const l = m.receber(x.subarray(i, i + BLOCO), inicio + i / taxa, a4, fixa);
    if (l) lidas.push({ ...l, t: inicio + i / taxa });
  }
  return lidas;
}

test.each([44100, 48000])("cada corda, no lugar ou fora dele, erra menos de 1 centésimo (%i Hz)", (taxa) => {
  SOLTAS.forEach((solta, k) => {
    for (const desvio of [-1.5, -0.3, -0.06, 0, 0.04, 0.4])
      for (const fundamental of [1, 0.15]) {
        const lidas = medir(corda(solta + desvio, 0.4, taxa, { fundamental }), taxa);
        expect(lidas.length).toBeGreaterThan(10);
        for (const l of lidas) {
          expect(l.corda).toBe(k);
          expect(Math.abs(l.desvio - desvio), `corda ${k}, desvio ${desvio}`).toBeLessThan(0.01);
        }
      }
  });
});

test("Sol muito frouxo é lido com a corda escolhida à mão, sem trocar de oitava", () => {
  for (const desvio of [-9, -7, -4])
    expect(medir(corda(55 + desvio, 0.4, 48000, { fundamental: 0.3 }), 48000, 440, 0).at(-1)!.desvio).toBeCloseTo(desvio, 1);
});

test("silêncio e ruído não movem o ponteiro; nota com chiado continua certa", () => {
  expect(medir(new Float32Array(48000), 48000)).toEqual([]);
  expect(medir(corda(69, 1, 48000, { ruido: 0.1 }).map((v, i) => v - corda69[i]!), 48000)).toEqual([]);
  const l = medir(corda(69, 0.5, 48000, { ruido: 0.02 }), 48000);
  for (const x of l) expect(Math.abs(x.desvio)).toBeLessThan(0.03);
});
const corda69 = corda(69, 1, 48000);

test("só dá por afinada a corda que fica no lugar por 0,6 s", () => {
  const certa = medir(corda(69, 1.2, 48000), 48000);
  const primeira = certa.find((l) => l.firme)!;
  expect(primeira.t - certa[0]!.t).toBeGreaterThanOrEqual(0.6);
  expect(primeira.t - certa[0]!.t).toBeLessThan(0.65);
  expect(medir(corda(69, 0.5, 48000), 48000).some((l) => l.firme)).toBe(false);
  expect(medir(corda(69.08, 1.5, 48000), 48000).some((l) => l.firme)).toBe(false);
});

test("o ataque agudo da corda beliscada não estraga a leitura", () => {
  const l = medir(corda(62, 1, 48000, { ataque: 0.4 }), 48000);
  expect(Math.abs(l.find((x) => x.t > 0.3)!.desvio)).toBeLessThan(0.01);
});

test("ao trocar de corda, nunca mostra um som no meio do caminho", () => {
  const m = new Medidor(48000);
  medir(corda(69, 0.6, 48000), 48000, 440, null, m);
  const l = medir(corda(62, 0.6, 48000), 48000, 440, null, m, 0.6);
  for (const x of l.filter((y) => y.t > 0.7)) expect([x.corda, Math.abs(x.desvio) < 0.02]).toEqual([1, true]);
  expect(l.some((x) => x.corda === 0 || x.corda === 3)).toBe(false);
});

test("duas cordas vizinhas soando juntas não viram uma terceira", () => {
  for (const [a, b] of [[55, 62], [62, 69], [69, 76]] as const)
    for (const peso of [0.4, 1]) for (const erro of [0, 0.02]) {
      const outra = corda(b + erro, 0.6, 48000);
      const lidas = medir(corda(a, 0.6, 48000).map((v, i) => v + peso * outra[i]!), 48000);
      for (const l of lidas) expect(Math.abs(l.desvio), `${a}+${b}, peso ${peso}: corda ${l.corda}`).toBeLessThan(0.1);
    }
});

test("o Lá de referência muda todas as cordas", () => {
  expect(medir(corda(55, 0.4, 48000, { a4: 442 }), 48000, 442).at(-1)!.desvio).toBeCloseTo(0, 2);
  expect(medir(corda(55, 0.4, 48000, { a4: 442 }), 48000, 440).at(-1)!.desvio).toBeCloseTo(0.0785, 2);
});

test("escolha da corda, som de outra corda e sons que não são do violino", () => {
  expect(lerAltura(frequencia(71), 440, null)).toMatchObject({ corda: 2, outra: null });
  // Escolheu Mi e tocou Lá: não pode mandar apertar a corda Mi.
  expect(lerAltura(frequencia(69), 440, 3)).toMatchObject({ corda: 3, outra: 2 });
  expect(lerAltura(frequencia(72), 440, 3)).toMatchObject({ corda: 3, outra: null });
  expect(lerAltura(frequencia(46), 440, null)).toBeNull();
  expect(lerAltura(frequencia(84), 440, null)).toBeNull();
});

test("conselho: grave aperta, aguda solta", () => {
  expect([-0.3, -0.05, 0, 0.05, 0.3].map(aconselhar)).toEqual(["apertar", "afinada", "afinada", "afinada", "soltar"]);
});
