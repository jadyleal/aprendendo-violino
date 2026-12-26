/** Galáxia ou lista: cada aparelho lembra a sua. */

const CHAVE = "violino.vista";

export function lerVista(): boolean {
  try {
    return localStorage.getItem(CHAVE) !== "lista";
  } catch {
    return true;
  }
}

export function guardarVista(galaxia: boolean) {
  try {
    localStorage.setItem(CHAVE, galaxia ? "galaxia" : "lista");
  } catch {
    // Sem armazenamento (modo privado): vale só nesta visita.
  }
}

let suporta: boolean | null = null;
/** Guardado: cada teste cria um contexto, e o navegador limita quantos existem. */
export function temWebGL(): boolean {
  if (suporta !== null) return suporta;
  // O jsdom dos testes tem canvas, mas não este tipo.
  if (!("WebGL2RenderingContext" in globalThis)) return (suporta = false);
  const g = document.createElement("canvas").getContext("webgl2");
  g?.getExtension("WEBGL_lose_context")?.loseContext();
  return (suporta = g !== null);
}
