/** Texturas do espaço, feitas na hora. */

import { CanvasTexture, Color, SRGBColorSpace } from "three";

const L = 192;
const A = 96;

/** Ponto de luz que se apaga nas bordas. */
export function brilho(): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 128;
  const g = tela.getContext("2d")!;
  const luz = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  luz.addColorStop(0, "rgb(255 255 255 / 1)");
  luz.addColorStop(0.35, "rgb(255 255 255 / 0.45)");
  luz.addColorStop(1, "rgb(255 255 255 / 0)");
  g.fillStyle = luz;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(tela);
}

/** Ruído suave que se emenda na volta do planeta. */
function criarRuido(semente: number) {
  const sorte = (x: number, y: number) => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(semente, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const suave = (t: number) => t * t * (3 - 2 * t);
  const camada = (x: number, y: number, volta: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [suave(x - i), suave(y - j)];
    const p = (a: number, b: number) => sorte(((a % volta) + volta) % volta, b);
    return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v;
  };
  /** u e v de 0 a 1; devolve de 0 a 1. */
  return (u: number, v: number) => {
    let [s, peso, soma] = [0, 0.5, 0];
    for (let o = 0, f = 5; o < 4; o++, f *= 2, peso /= 2) {
      s += camada(u * f, v * f * 0.6 + o * 17, f) * peso;
      soma += peso;
    }
    return s / soma;
  };
}

/** Superfície de planeta, sempre igual para a mesma música. */
export function criarSuperficie(id: number, matiz: number): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = L;
  tela.height = A;
  const g = tela.getContext("2d")!;
  const imagem = g.createImageData(L, A);
  const ruido = criarRuido(id * 7919 + 13);
  const gasoso = id % 2 === 0;
  const cor = (dm: number, s: number, l: number) => new Color().setHSL((matiz + dm + 1) % 1, s, l, SRGBColorSpace);
  const cores = [cor(0.06, 0.75, 0.2), cor(0, 0.8, 0.48), cor(-0.05, 0.85, 0.68), cor(-0.1, 0.5, 0.9)];
  const c = new Color();
  for (let y = 0; y < A; y++)
    for (let x = 0; x < L; x++) {
      const [u, v] = [x / L, y / A];
      const n = ruido(u, v);
      // Gasoso: faixas onduladas. Rochoso: mares, terras e neve.
      const t = gasoso ? 0.5 + 0.5 * Math.sin((v * 9 + n * 2.6 + (id % 5)) * Math.PI)
        : Math.min(1, Math.max(0, (n - 0.28) * 2.1 + Math.max(0, Math.abs(v - 0.5) - 0.38) * 5));
      const k = Math.min(2, Math.floor(t * 3));
      c.copy(cores[k]!).lerp(cores[k + 1]!, t * 3 - k).convertLinearToSRGB();
      const p = (y * L + x) * 4;
      imagem.data[p] = c.r * 255;
      imagem.data[p + 1] = c.g * 255;
      imagem.data[p + 2] = c.b * 255;
      imagem.data[p + 3] = 255;
    }
  g.putImageData(imagem, 0, 0);
  const t = new CanvasTexture(tela);
  t.colorSpace = SRGBColorSpace;
  return t;
}
