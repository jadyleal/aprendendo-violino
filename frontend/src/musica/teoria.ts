/** Explicações de teoria calculadas a partir da própria música. */

import { LETRAS, MIDI_MIN, NOME_LETRA, alteracaoDaArmadura, grau, midi, moverGrau } from "./alturas";
import { criarConteudo } from "./edicao";
import {
  FIGURAS, NOME_FIGURA, duracaoDoCompasso, ehComposto, ehQuialtera, nomeDuracao, pulsoDoCompasso,
  ticksDaFigura,
} from "./tempo";
import type { Altura, Conteudo, Evento, Modo } from "./tipos";
import { nomeTonalidade } from "./tonalidade";

export type Topico = "pauta" | "violino" | "ritmo" | "compasso" | "tonalidade" | "escalas";

export interface Explicacao { titulo: string; texto: string; topico: Topico }

const GRAU_PRIMEIRA_LINHA = 30; // Mi4, na clave de Sol

export const juntar = (nomes: string[]) => nomes.length < 2 ? nomes.join("")
  : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;

/** Onde a nota fica na pauta com clave de Sol. */
export function lugarNaPauta(a: Altura): string {
  const p = grau(a) - GRAU_PRIMEIRA_LINHA;
  if (p >= 0 && p <= 8) return p % 2 === 0 ? `na ${p / 2 + 1}ª linha` : `no ${(p + 1) / 2}º espaço`;
  const abaixo = p < 0;
  const distancia = abaixo ? -p : p - 8;
  const onde = abaixo ? "abaixo" : "acima";
  if (distancia === 1) return `logo ${onde} da pauta`;
  const linha = Math.floor(distancia / 2);
  return distancia % 2 === 0 ? `na ${linha}ª linha suplementar ${onde} da pauta`
    : `logo ${onde} da ${linha}ª linha suplementar`;
}

/** Duração em pulsos: "1 pulso", "1 1/2 pulso", "1/3 de pulso". */
export function emPulsos(ticks: number, pulso: number): string {
  const inteiro = Math.floor(ticks / pulso);
  const resto = ticks - inteiro * pulso;
  if (resto === 0) return `${inteiro} ${inteiro === 1 ? "pulso" : "pulsos"}`;
  let [a, b] = [resto, pulso];
  while (b) [a, b] = [b, a % b];
  const fracao = `${resto / a}/${pulso / a}`;
  return inteiro ? `${inteiro} ${fracao} ${inteiro === 1 ? "pulso" : "pulsos"}` : `${fracao} de pulso`;
}

export function figuraDoPulso(tempos: number, unidade: number): string {
  const pulso = pulsoDoCompasso(tempos, unidade);
  for (const pontos of [0, 1]) {
    const f = FIGURAS.find((x) => ticksDaFigura(x, pontos) === pulso);
    if (f) return NOME_FIGURA[f] + (pontos ? " pontuada" : "");
  }
  return "pulso";
}

/** "3 pulsos de semínima" */
export function pulsosDoCompasso(tempos: number, unidade: number): string {
  const n = duracaoDoCompasso(tempos, unidade) / pulsoDoCompasso(tempos, unidade);
  return `${n} ${n === 1 ? "pulso" : "pulsos"} de ${figuraDoPulso(tempos, unidade)}`;
}

export function explicarFormula(tempos: number, unidade: number): string {
  const base = `Cada compasso cheio tem ${pulsosDoCompasso(tempos, unidade)}. O primeiro é o mais forte.`;
  return ehComposto(tempos, unidade)
    ? `${base} É um compasso composto: cada pulso se divide em três partes iguais.`
    : `${base} É um compasso simples: cada pulso se divide em duas partes iguais.`;
}

export function explicarArmadura(quintas: number, modo: Modo): string {
  const tom = nomeTonalidade(quintas, modo);
  if (quintas === 0) return `Sem sustenidos nem bemóis na clave. A música está indicada em ${tom}.`;
  const ordem = ["F", "C", "G", "D", "A", "E", "B"] as const;
  const letras = quintas > 0 ? ordem.slice(0, quintas) : [...ordem].reverse().slice(0, -quintas);
  const um = letras.length === 1;
  const sinal = (quintas > 0 ? "sustenido" : "bemol") + (um ? "" : quintas > 0 ? "s" : "");
  const nome = um ? sinal : quintas > 0 ? sinal : "bemóis";
  return `${juntar(letras.map((l) => NOME_LETRA[l]))} ${um ? "é" : "são"} ${nome} em toda a música, `
    + `salvo quando outro sinal aparece. A tonalidade indicada é ${tom}.`;
}

/** Tônica mais grave que o violino alcança nessa tonalidade. */
export function tonica(quintas: number, modo: Modo): Altura {
  // Cada quinta sobe quatro letras; a relativa menor fica duas letras abaixo.
  const letra = LETRAS[(((quintas * 4 + (modo === "menor" ? 5 : 0)) % 7) + 7) % 7]!;
  const base = { letra, alteracao: alteracaoDaArmadura(letra, quintas) };
  return [3, 4].map((oitava) => ({ ...base, oitava })).find((a) => midi(a) >= MIDI_MIN)!;
}

function explicarGrau(a: Altura, quintas: number, modo: Modo): string {
  const tom = nomeTonalidade(quintas, modo);
  if (a.alteracao !== alteracaoDaArmadura(a.letra, quintas))
    return `Esta nota não faz parte da escala de ${tom}${modo === "menor" ? " natural" : ""}.`;
  const n = (((grau(a) - grau(tonica(quintas, modo))) % 7) + 7) % 7 + 1;
  return `É o ${n}º grau da escala de ${tom}${n === 1 ? ", a nota principal, chamada tônica" : ""}.`;
}

/** O que há para saber sobre um evento e o compasso em que ele está. */
export function explicar(conteudo: Conteudo, c: number, i: number): Explicacao[] {
  const m = conteudo.compassos[c]!;
  const e: Evento = m.eventos[i]!;
  const pulso = pulsoDoCompasso(m.tempos, m.unidade);
  const dura = emPulsos(e.duracao, pulso);
  const lista: Explicacao[] = [];
  if (e.altura)
    lista.push({
      titulo: "Nota", topico: "pauta",
      texto: `${NOME_LETRA[e.altura.letra]} fica ${lugarNaPauta(e.altura)}. `
        + explicarGrau(e.altura, m.quintas, m.modo),
    });
  let ritmo = e.altura ? `Esta ${nomeDuracao(e)} dura ${dura}.`
    : `A pausa de ${nomeDuracao(e)} é um silêncio de ${dura}.`;
  if (e.pontos === 1) ritmo += " O ponto soma metade do valor da figura.";
  if (ehQuialtera(e)) {
    const [atual, normal] = e.quialtera;
    ritmo += ` Na quiáltera, ${atual} notas ocupam o tempo de ${normal}.`;
  }
  if (e.ligada) ritmo += " A ligadura soma esta nota à próxima, sem tocar de novo.";
  lista.push(
    { titulo: "Ritmo", topico: "ritmo", texto: ritmo },
    { titulo: `Compasso ${m.tempos}/${m.unidade}`, topico: "compasso", texto: explicarFormula(m.tempos, m.unidade) },
    { titulo: "Armadura", topico: "tonalidade", texto: explicarArmadura(m.quintas, m.modo) },
  );
  return lista;
}

/** Uma oitava subindo e descendo, na primeira posição. A menor é a natural. */
export function criarEscala(quintas: number, modo: Modo, bpm = 60): Conteudo {
  const inicio = tonica(quintas, modo);
  const subida = [0, 1, 2, 3, 4, 5, 6, 7];
  const graus = [...subida, ...subida.slice(0, -1).reverse()];
  const vazio = criarConteudo({
    titulo: `Escala de ${nomeTonalidade(quintas, modo)}${modo === "menor" ? " natural" : ""}`,
    compositor: null, tempos: 4, unidade: 4, quintas, modo, bpm, quantidade: 4,
  });
  return {
    ...vazio,
    compassos: vazio.compassos.map((compasso, c) => ({
      ...compasso,
      eventos: graus.slice(c * 4, c * 4 + 4).map((g, k): Evento => {
        const ultima = c * 4 + k === graus.length - 1;
        const figura = ultima ? "minima" : "seminima";
        return {
          inicio: k * ticksDaFigura("seminima"), duracao: ticksDaFigura(figura), tipo: "nota",
          altura: moverGrau(inicio, g, quintas), figura, pontos: 0, quialtera: [1, 1],
          ligada: false, digitacao: null,
        };
      }),
    })),
  };
}
