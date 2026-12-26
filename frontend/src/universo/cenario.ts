/** O que o fundo 3D mostra em cada tela. Sem desenho: só o pedido e as contas de enquadramento. */

import { useEffect } from "react";

export type Cenario =
  | { tipo: "ceu" }
  /** Anel que lê as folhas. `lendo` acelera a varredura. */
  | { tipo: "portal"; folhas: number; lendo: boolean }
  /** O violino e a pauta que o envolve, com os pulsos do compasso no andamento escolhido. */
  | { tipo: "oficina"; tempos: number; bpm: number; matiz: number; quintas: number }
  /** Altura de cada dia, de 0 a 1. */
  | { tipo: "cristais"; dias: number[] }
  /** A música vista do espaço ou, treinando, de cima do chão. */
  | { tipo: "planeta"; id: number; matiz: number; pouso: boolean; andando: boolean }
  | { tipo: "estrela"; brilho: number; acesa: boolean }
  /** As cravelhas de perto. `girar`: 1 aperta, -1 solta, 0 não mexe. `som` vai de 0 a 1. */
  | { tipo: "cravelhas"; corda: number | null; girar: -1 | 0 | 1; som: number; afinadas: number[] };

const CEU: Cenario = { tipo: "ceu" };
let pedido: Cenario = CEU;
let ancora: HTMLElement | null = null;

export const cenarioAtual = () => pedido;
export const ancoraAtual = () => ancora;

/** A tela aberta diz o que quer no fundo; ao sair, volta o céu. */
export function useCenario(c: Cenario | null) {
  const texto = c && JSON.stringify(c);
  useEffect(() => {
    if (!texto) return;
    const meu = (pedido = JSON.parse(texto) as Cenario);
    return () => {
      if (pedido === meu) pedido = CEU;
    };
  }, [texto]);
}

/** Lugar da tela reservado ao objeto do cenário: ele acompanha a rolagem e o tamanho. */
export function useAncora(ref: { current: HTMLElement | null }) {
  useEffect(() => {
    const meu = (ancora = ref.current);
    return () => {
      if (ancora === meu) ancora = null;
    };
  }, [ref]);
}

/** Cor do tom, a mesma do planeta da música na galáxia: vizinhos no ciclo das quintas são parecidos. */
export const matizDoTom = (quintas: number) => ((((quintas % 12) + 12) % 12) / 12 + 0.58) % 1;

/** Meio ângulo da câmera, em radianos. */
export const MEIO_CAMPO = (25 * Math.PI) / 180;

/** Retângulo da janela, em pixels, para o plano a `longe` unidades da câmera. */
export function noEspaco(r: { x: number; y: number; w: number; h: number }, largura: number, altura: number, longe: number) {
  const porPixel = (2 * Math.tan(MEIO_CAMPO) * longe) / altura;
  return {
    x: (r.x + r.w / 2 - largura / 2) * porPixel, y: (altura / 2 - r.y - r.h / 2) * porPixel,
    w: r.w * porPixel, h: r.h * porPixel,
  };
}

/** Esfera que, vista da câmera, ocupa `abertura` radianos do centro à borda, na direção pedida. */
export function esferaNaDirecao(paraDireita: number, paraCima: number, abertura: number, raio: number) {
  const d = raio / Math.sin(abertura);
  return {
    x: d * Math.sin(paraDireita) * Math.cos(paraCima), y: d * Math.sin(paraCima),
    z: -d * Math.cos(paraDireita) * Math.cos(paraCima),
  };
}
