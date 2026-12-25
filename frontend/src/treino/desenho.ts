/** Desenho da pista em canvas. Recebe tudo pronto; não guarda estado. */

import { MIDI_MAX, midi, nomeAltura } from "../musica/alturas";
import { CORDAS } from "../musica/digitacao";
import { type Execucao, type NotaExecucao, indiceEm } from "../musica/execucao";
import { textoDedo } from "../musica/musicxml";
import { COR_CORDA, COR_PROBLEMA } from "../componentes/Pauta";
import type { Veredito } from "./avaliacao";
import { SITUACOES } from "./ResultadoGravacao";
import type { Trecho } from "./transporte";

export interface Quadro {
  largura: number;
  altura: number;
  tempo: number;
  contagem: number | null;
  vertical: boolean;
  grande: boolean;
  efeitos: boolean;
  loop: Trecho | null;
  /** O que a gravação achou de cada nota. */
  notas: ReadonlyMap<number, Veredito> | null;
  /** Nota em destaque no passo a passo. */
  atual: number | null;
}

const FONTE = '"Segoe UI", system-ui, sans-serif';
/** Posição da linha de execução, a partir de onde as notas saem. */
const LINHA_HORIZONTAL = 0.2;
const LINHA_VERTICAL = 0.22;
const DURACAO_ONDA = 0.45;
/** Espaço do nome da corda, que o texto das notas não invade. */
const ROTULO_HORIZONTAL = 60;
const ROTULO_VERTICAL = 36;

/** Pixels por segundo de música: as notas curtas precisam caber o número do dedo. */
export function escala(x: Execucao, extensao: number, grande: boolean): number {
  const duracoes = x.notas.map((n) => n.fim - n.inicio).sort((a, b) => a - b);
  // O 1º decil ignora um ornamento isolado, que espalharia a música inteira.
  const curta = duracoes[Math.floor(duracoes.length / 10)] ?? 1;
  const minimo = grande ? 58 : 42;
  return Math.min(Math.max(minimo / curta, extensao / 8), extensao / 1.6);
}

/**
 * Faixas de cada corda: na horizontal, Mi em cima (como o som na pauta);
 * na vertical, Sol à esquerda (como quem toca vê o violino).
 */
export const faixaDaCorda = (indice: number, vertical: boolean) => (vertical ? indice : 3 - indice);

export function desenhar(g: CanvasRenderingContext2D, x: Execucao, q: Quadro) {
  const { largura: L, altura: A, vertical } = q;
  // Tudo é calculado em "ao longo" (tempo) e "através" (cordas).
  const extensao = vertical ? A : L;
  const atraves = vertical ? L : A;
  const margem = vertical ? 0 : 22; // números dos compassos
  const faixa = (atraves - margem) / 4;
  const linha = extensao * (vertical ? LINHA_VERTICAL : LINHA_HORIZONTAL);
  const px = escala(x, extensao, q.grande);
  const pos = (t: number) => linha + (t - q.tempo) * px;
  const ret = (a: number, b: number, tam: number, esp: number): [number, number, number, number] =>
    vertical ? [b, extensao - a - tam, esp, tam] : [a, b, tam, esp];

  g.clearRect(0, 0, L, A);
  g.textBaseline = "middle";

  if (q.loop) {
    const a = Math.max(0, pos(q.loop.inicio));
    const b = Math.min(extensao, pos(q.loop.fim));
    g.fillStyle = "rgb(255 255 255 / 0.05)";
    if (b > a) g.fillRect(...ret(a, 0, b - a, atraves));
  }

  // Cordas, da mais grossa à mais fina.
  CORDAS.forEach((c, k) => {
    const centro = margem + faixa * (faixaDaCorda(k, vertical) + 0.5);
    const espessura = 4 - k * 0.8;
    if (q.efeitos) {
      // Um facho de luz em volta de cada corda.
      const [x0, y0, w, h] = ret(0, centro - faixa / 2, extensao, faixa);
      const luz = vertical ? g.createLinearGradient(x0, 0, x0 + w, 0) : g.createLinearGradient(0, y0, 0, y0 + h);
      luz.addColorStop(0, "transparent");
      luz.addColorStop(0.5, COR_CORDA[c.id]);
      luz.addColorStop(1, "transparent");
      g.globalAlpha = 0.1;
      g.fillStyle = luz;
      g.fillRect(x0, y0, w, h);
    }
    g.globalAlpha = 0.55;
    g.fillStyle = COR_CORDA[c.id];
    g.fillRect(...ret(0, centro - espessura / 2, extensao, espessura));
    g.globalAlpha = 1;
  });

  // Barras de compasso.
  g.font = `600 13px ${FONTE}`;
  g.textAlign = "left";
  x.compassos.forEach((c, k) => {
    const a = pos(c.inicio);
    if (a < -2 || a > extensao) return;
    g.fillStyle = "rgb(223 227 255 / 0.35)";
    g.fillRect(...ret(a, margem, 1.5, atraves - margem));
    g.fillStyle = "#aab1d6";
    if (vertical) g.fillText(String(k + 1), 4, extensao - a - 10);
    else g.fillText(String(k + 1), a + 4, 11);
  });
  const fim = pos(x.duracao);
  if (fim < extensao) {
    g.fillStyle = "#dfe3ff";
    g.fillRect(...ret(fim, margem, 4, atraves - margem));
  }

  const primeira = Math.max(0, indiceEm(x.notas, q.tempo - linha / px) - 1);
  for (let k = primeira; k < x.notas.length; k++) {
    const n = x.notas[k]!;
    if (pos(n.inicio) > extensao) break;
    if (pos(n.fim) < 0) continue;
    const ativa = q.contagem === null
      && (q.atual !== null ? q.atual === k : n.inicio <= q.tempo + 1e-6 && n.fim > q.tempo);
    desenharNota(g, n, ativa, n.fim <= q.tempo && !ativa, q.notas?.get(k) ?? null);
  }

  function desenharNota(
    ctx: CanvasRenderingContext2D, n: NotaExecucao, ativa: boolean, passou: boolean, veredito: Veredito | null,
  ) {
    const julgada = passou && veredito ? SITUACOES[veredito.situacao] : null;
    const d = n.digitada?.digitacao ?? null;
    // Sem digitação: a nota aguda demais fica na corda Mi; a grave demais, na Sol.
    const corda = d ? CORDAS.findIndex((c) => c.id === d.corda) : midi(n.altura) > MIDI_MAX ? 3 : 0;
    const cor = d ? COR_CORDA[d.corda] : COR_PROBLEMA;
    const esp = Math.min(faixa * 0.72, q.grande ? 84 : 60);
    const a = pos(n.inicio);
    const tam = Math.max((n.fim - n.inicio) * px - 3, 6);
    const b = margem + faixa * (faixaDaCorda(corda, vertical) + 0.5) - esp / 2;
    const r = ret(a, b, tam, esp);
    ctx.save();
    ctx.globalAlpha = julgada ? 0.85 : passou ? 0.3 : 1;
    if (q.efeitos && !passou) {
      ctx.shadowColor = cor;
      ctx.shadowBlur = ativa ? 28 : 10;
    }
    ctx.beginPath();
    ctx.roundRect(...r, Math.min(10, tam / 2));
    ctx.fillStyle = ativa ? cor : "#10142b";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ativa ? "#ffffff" : julgada?.cor ?? cor;
    ctx.stroke();
    if (ativa && q.efeitos && q.atual === null) {
      // Onda que sai da linha quando a nota chega.
      const idade = (q.tempo - n.inicio) / DURACAO_ONDA;
      if (idade >= 0 && idade < 1) {
        const [cx, cy] = vertical ? [b + esp / 2, extensao - linha] : [linha, b + esp / 2];
        ctx.save();
        ctx.globalAlpha = 1 - idade;
        ctx.strokeStyle = cor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, esp * (0.4 + idade * 0.6), 0, 2 * Math.PI);
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(...r, Math.min(10, tam / 2));
      }
    }
    ctx.clip();

    // O texto fica no começo da nota e permanece visível enquanto ela passa da linha.
    ctx.fillStyle = ativa ? "#04060f" : "#ffffff";
    const dedo = julgada ? julgada.sinal : n.digitada ? textoDedo(n.digitada) : "?";
    if (julgada) ctx.fillStyle = julgada.cor;
    const corpo = Math.min(esp * 0.62, q.grande ? 40 : 30);
    const posicao = !julgada && d && d.posicao > 1 ? `${d.posicao}ª` : "";
    const corpoPosicao = q.grande ? 17 : 13;
    const reservado = vertical ? ROTULO_VERTICAL : ROTULO_HORIZONTAL;
    const visivel = Math.min(Math.max(0, reservado - a), Math.max(0, tam - corpo * 1.5));
    if (vertical) {
      const x0 = r[0] + esp / 2;
      const base = r[1] + r[3] - visivel;
      ctx.textAlign = "center";
      ctx.font = `800 ${Math.min(corpo, tam * 0.8)}px ${FONTE}`;
      ctx.fillText(dedo, posicao ? x0 - corpo * 0.3 : x0, base - Math.min(tam / 2, corpo * 0.72));
      if (posicao) {
        ctx.font = `700 ${corpoPosicao}px ${FONTE}`;
        ctx.textAlign = "right";
        ctx.fillText(posicao, r[0] + esp - 5, base - Math.min(tam / 2, corpo * 0.72));
        ctx.textAlign = "center";
      }
      if (tam - visivel > corpo + 26) {
        ctx.font = `600 ${q.grande ? 17 : 14}px ${FONTE}`;
        ctx.fillText(nomeAltura(n.altura), x0, base - corpo * 1.25 - 8);
      }
    } else {
      ctx.textAlign = "left";
      ctx.font = `800 ${corpo}px ${FONTE}`;
      const w = ctx.measureText(dedo).width;
      const x0 = a + visivel + Math.min(10, Math.max(2, (tam - w) / 2));
      ctx.fillText(dedo, x0, b + esp / 2 + 1);
      if (posicao) {
        ctx.font = `700 ${corpoPosicao}px ${FONTE}`;
        ctx.fillText(posicao, x0, b + esp - corpoPosicao * 0.7);
      }
      ctx.font = `600 ${q.grande ? 18 : 15}px ${FONTE}`;
      const nome = nomeAltura(n.altura);
      if (tam - visivel > w + ctx.measureText(nome).width + 24) ctx.fillText(nome, x0 + w + 8, b + esp / 2 + 1);
    }
    ctx.restore();
  }

  // Linha de execução.
  g.save();
  if (q.efeitos) {
    g.shadowColor = "#ffffff";
    g.shadowBlur = 14;
  }
  g.fillStyle = "#ffffff";
  g.fillRect(...ret(linha - 1.5, margem, 3, atraves - margem));
  g.restore();

  // Nome das cordas, sempre visível atrás da linha.
  g.font = `800 ${q.grande ? 20 : 16}px ${FONTE}`;
  CORDAS.forEach((c, k) => {
    const centro = margem + faixa * (faixaDaCorda(k, vertical) + 0.5);
    const w = g.measureText(c.nome).width + 14;
    const cx = vertical ? centro : 8 + w / 2;
    const cy = vertical ? A - 18 : centro;
    g.fillStyle = "#090b16";
    g.beginPath();
    g.roundRect(cx - w / 2, cy - 14, w, 28, 6);
    g.fill();
    g.fillStyle = COR_CORDA[c.id];
    g.textAlign = "center";
    g.fillText(c.nome, cx, cy + 1);
  });

  if (q.contagem !== null) {
    g.fillStyle = "rgb(9 11 22 / 0.55)";
    g.fillRect(0, 0, L, A);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.font = `800 ${Math.min(L, A) * 0.45}px ${FONTE}`;
    g.fillText(String(q.contagem), L / 2, A / 2);
  }
}
