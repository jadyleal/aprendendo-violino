/** Perguntas de teoria geradas na hora. As respostas certas vêm do motor musical. */

import { LETRAS, MIDI_MAX, MIDI_MIN, NOME_LETRA, midi, moverGrau, nomeAltura } from "./alturas";
import { candidatos, descreverDigitacao, mesmaDigitacao } from "./digitacao";
import { colocar, criarConteudo } from "./edicao";
import {
  emPulsos, explicarArmadura, explicarFormula, juntar, lugarNaPauta, pulsosDoCompasso, tonica,
} from "./teoria";
import { TICKS_SEMINIMA, nomeDuracao, ticksDaFigura } from "./tempo";
import type { Altura, Conteudo, Figura, Modo } from "./tipos";
import { nomeTonalidade } from "./tonalidade";

export type TipoExercicio = "leitura" | "digitacao" | "ritmo" | "compasso" | "armadura" | "escala";

export interface Questao {
  pergunta: string;
  conteudo: Conteudo;
  opcoes: string[];
  certa: number;
  explicacao: string;
}

type Sorteio = () => number;

const NATURAIS: Altura[] = [3, 4, 5].flatMap((oitava) =>
  LETRAS.map((letra): Altura => ({ letra, alteracao: 0, oitava })))
  .filter((a) => midi(a) >= MIDI_MIN && midi(a) <= MIDI_MAX);
const SI4: Altura = { letra: "B", alteracao: 0, oitava: 4 };
const FORMULAS: [number, number][] = [[2, 4], [3, 4], [4, 4], [2, 2], [3, 8], [6, 8], [9, 8], [12, 8]];
const DURACOES: [Figura, number][] = [
  ["semibreve", 0], ["minima", 1], ["minima", 0], ["seminima", 1], ["seminima", 0],
  ["colcheia", 0], ["semicolcheia", 0],
];

const escolher = <T>(itens: T[], sorteio: Sorteio): T =>
  itens[Math.min(itens.length - 1, Math.floor(sorteio() * itens.length))]!;

function embaralhar<T>(itens: T[], sorteio: Sorteio): T[] {
  const lista = [...itens];
  for (let k = lista.length - 1; k > 0; k--) {
    const j = Math.min(k, Math.floor(sorteio() * (k + 1)));
    [lista[k], lista[j]] = [lista[j]!, lista[k]!];
  }
  return lista;
}

/** Um compasso só, sem marca de andamento para não distrair. */
function compasso(
  altura: Altura | null, { tempos = 4, unidade = 4, quintas = 0, figura = "seminima" as Figura, pontos = 0 } = {},
): Conteudo {
  const vazio = criarConteudo({
    titulo: "Exercício", compositor: null, tempos, unidade, quintas, modo: "maior", bpm: 60, quantidade: 1,
  });
  const c = altura ? colocar(vazio, 0, 0, { altura, ligada: false, digitacao: null }, figura, pontos) : vazio;
  return { ...c, andamentos: [] };
}

function comOpcoes(certa: string, erradas: string[], sorteio: Sorteio) {
  const outras = embaralhar([...new Set(erradas)].filter((o) => o !== certa), sorteio).slice(0, 3);
  const opcoes = embaralhar([certa, ...outras], sorteio);
  return { opcoes, certa: opcoes.indexOf(certa) };
}

function gerar(tipo: TipoExercicio, sorteio: Sorteio): Questao {
  switch (tipo) {
    case "leitura": {
      const a = escolher(NATURAIS, sorteio);
      return {
        pergunta: "Qual é esta nota?", conteudo: compasso(a),
        opcoes: LETRAS.map((l) => NOME_LETRA[l]), certa: LETRAS.indexOf(a.letra),
        explicacao: `${NOME_LETRA[a.letra]} fica ${lugarNaPauta(a)}.`,
      };
    }
    case "digitacao": {
      const a = escolher(NATURAIS, sorteio);
      const possiveis = candidatos(a);
      const certa = possiveis.find((d) => d.dedo === 0) ?? possiveis[0]!;
      const erradas = NATURAIS.flatMap(candidatos)
        .filter((d) => !possiveis.some((p) => mesmaDigitacao(p, d))).map(descreverDigitacao);
      const outra = possiveis.find((d) => d !== certa);
      return {
        pergunta: "Como tocar esta nota na primeira posição?", conteudo: compasso(a),
        ...comOpcoes(descreverDigitacao(certa), erradas, sorteio),
        explicacao: `${nomeAltura(a)}: ${descreverDigitacao(certa)}`
          + `${outra ? `. Também dá com ${descreverDigitacao(outra)}` : ""}.`,
      };
    }
    case "ritmo": {
      const [figura, pontos] = escolher(DURACOES, sorteio);
      const valor = (f: Figura, p: number) => emPulsos(ticksDaFigura(f, p), TICKS_SEMINIMA);
      const nome = nomeDuracao({ figura, pontos, quialtera: [1, 1] });
      return {
        pergunta: "Em 4/4, quanto dura esta nota?", conteudo: compasso(SI4, { figura, pontos }),
        opcoes: DURACOES.map(([f, p]) => valor(f, p)),
        certa: DURACOES.findIndex(([f, p]) => f === figura && p === pontos),
        explicacao: `É uma ${nome}: dura ${valor(figura, pontos)}.`,
      };
    }
    case "compasso": {
      const [tempos, unidade] = escolher(FORMULAS, sorteio);
      return {
        pergunta: `Como se conta um compasso ${tempos}/${unidade}?`,
        conteudo: compasso(null, { tempos, unidade }),
        ...comOpcoes(pulsosDoCompasso(tempos, unidade), FORMULAS.map(([t, u]) => pulsosDoCompasso(t, u)), sorteio),
        explicacao: explicarFormula(tempos, unidade),
      };
    }
    case "armadura": {
      const todas = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
      const quintas = escolher(todas, sorteio);
      return {
        pergunta: "Qual tonalidade maior usa esta armadura?", conteudo: compasso(null, { quintas }),
        ...comOpcoes(nomeTonalidade(quintas, "maior"), todas.map((q) => nomeTonalidade(q, "maior")), sorteio),
        explicacao: explicarArmadura(quintas, "maior"),
      };
    }
    case "escala": {
      const quintas = escolher([-4, -3, -2, -1, 0, 1, 2, 3, 4], sorteio);
      const modo = escolher<Modo>(["maior", "menor"], sorteio);
      const inicio = tonica(quintas, modo);
      const notas = [0, 1, 2, 3, 4, 5, 6].map((k) => moverGrau(inicio, k, quintas));
      const semOitava = (a: Altura) => nomeAltura(a).slice(0, -1);
      const k = escolher([1, 2, 3, 4, 5, 6], sorteio);
      const nota = notas[k]!;
      // A mesma letra com outro sinal é o engano mais comum.
      const vizinhas = [-1, 1].map((d) => ({ ...nota, alteracao: nota.alteracao + d }))
        .filter((a) => Math.abs(a.alteracao) <= 1);
      const nome = `${nomeTonalidade(quintas, modo)}${modo === "menor" ? " natural" : ""}`;
      return {
        pergunta: `Na escala de ${nome}, que começa nesta nota, qual é a ${k + 1}ª nota?`,
        conteudo: compasso(inicio, { quintas }),
        ...comOpcoes(semOitava(nota), [...vizinhas, ...notas].map(semOitava), sorteio),
        explicacao: `${nome}: ${juntar(notas.map(semOitava))}. A ${k + 1}ª é ${semOitava(nota)}.`,
      };
    }
  }
}

/** Pergunta nova, diferente da anterior. */
export function criarQuestao(
  tipo: TipoExercicio, anterior: Questao | null = null, sorteio: Sorteio = Math.random,
): Questao {
  let nova = gerar(tipo, sorteio);
  for (let k = 0; k < 20 && nova.explicacao === anterior?.explicacao; k++) nova = gerar(tipo, sorteio);
  return nova;
}
