/** Texturas do espaço, feitas na hora. */

import { CanvasTexture } from "three";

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
