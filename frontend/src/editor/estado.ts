/** Estado do editor: seleção, figura de entrada e histórico de desfazer. */

import { alteracaoDaArmadura, alturaMaisProxima, midi, moverGrau } from "../musica/alturas";
import {
  SILENCIO, adicionarNota, alternarLigadura, alternarTercina, colocar, definirAltura, definirBpm,
  definirDigitacao, definirSom, definirTonalidade, eventoEm, inserirCompasso, removerCompasso,
  removerNota,
} from "../musica/edicao";
import { ehQuialtera } from "../musica/tempo";
import {
  ErroMusical, type Altura, type Conteudo, type Digitacao, type Figura, type Letra, type Modo,
} from "../musica/tipos";

const MAX_DESFAZER = 100;
const REFERENCIA_INICIAL = 71; // Si4, meio da pauta

export interface Posicao { c: number; i: number }

export interface EstadoEditor {
  conteudo: Conteudo;
  /** Conteúdo igual ao do servidor; serve para saber se há algo a salvar. */
  salvo: Conteudo;
  selecao: Posicao;
  /** A entrada passou da última nota: a próxima cria um compasso. */
  noFim: boolean;
  figura: Figura;
  pontos: number;
  passado: Conteudo[];
  futuro: Conteudo[];
  /** Campo de texto em edição, para desfazer de uma vez só. */
  campo: string | null;
  aviso: string | null;
}

export type Acao =
  | { tipo: "selecionar"; posicao: Posicao }
  | { tipo: "mover"; passos: 1 | -1 }
  | { tipo: "letra"; letra: Letra }
  | { tipo: "trocar"; letra: Letra }
  | { tipo: "adicionar"; onde: "antes" | "depois" }
  | { tipo: "remover" }
  | { tipo: "pausa" }
  | { tipo: "apagar" }
  | { tipo: "figura"; figura: Figura }
  | { tipo: "ponto" }
  | { tipo: "acidente"; alteracao: number }
  | { tipo: "grau"; passos: number }
  | { tipo: "ligadura" }
  | { tipo: "tercina" }
  | { tipo: "digitacao"; digitacao: Digitacao | null }
  | { tipo: "inserirCompasso" }
  | { tipo: "removerCompasso" }
  | { tipo: "tonalidade"; quintas: number; modo: Modo }
  | { tipo: "bpm"; bpm: number }
  | { tipo: "texto"; campo: "titulo" | "compositor"; valor: string }
  | { tipo: "desfazer" }
  | { tipo: "refazer" }
  | { tipo: "salvo"; conteudo: Conteudo };

export function iniciar(conteudo: Conteudo): EstadoEditor {
  return sincronizar({
    conteudo, salvo: conteudo, selecao: { c: 0, i: 0 }, noFim: false, figura: "seminima",
    pontos: 0, passado: [], futuro: [], campo: null, aviso: null,
  });
}

/** Mantém a seleção dentro da partitura e adota a figura da nota selecionada. */
function sincronizar(e: EstadoEditor): EstadoEditor {
  const c = Math.min(e.selecao.c, e.conteudo.compassos.length - 1);
  const i = Math.min(e.selecao.i, e.conteudo.compassos[c]!.eventos.length - 1);
  const atual = eventoEm(e.conteudo, c, i);
  const adotar = atual.tipo === "nota" && !ehQuialtera(atual);
  return {
    ...e, selecao: { c, i },
    figura: adotar ? atual.figura : e.figura,
    pontos: adotar ? atual.pontos : e.pontos,
  };
}

function mudar(e: EstadoEditor, conteudo: Conteudo, campo: string | null = null): EstadoEditor {
  if (conteudo === e.conteudo) return e;
  const continua = campo !== null && campo === e.campo;
  return sincronizar({
    ...e, conteudo, campo, futuro: [],
    passado: continua ? e.passado : [...e.passado, e.conteudo].slice(-MAX_DESFAZER),
  });
}

function vizinho({ conteudo, selecao: { c, i } }: EstadoEditor, passos: 1 | -1): Posicao | null {
  if (conteudo.compassos[c]!.eventos[i + passos]) return { c, i: i + passos };
  const outro = conteudo.compassos[c + passos];
  return outro ? { c: c + passos, i: passos === 1 ? 0 : outro.eventos.length - 1 } : null;
}

function avancar(e: EstadoEditor): EstadoEditor {
  const proximo = vizinho(e, 1);
  return proximo ? sincronizar({ ...e, selecao: proximo }) : { ...e, noFim: true };
}

function midiAnterior(e: EstadoEditor): number {
  const { c, i } = e.selecao;
  const antes = [
    ...e.conteudo.compassos.slice(0, c).flatMap((x) => x.eventos),
    ...e.conteudo.compassos[c]!.eventos.slice(0, i),
  ];
  const nota = antes.filter((x) => x.altura).at(-1);
  return nota ? midi(nota.altura!) : REFERENCIA_INICIAL;
}

/** Escreve nota ou pausa na seleção, com a figura de entrada, e avança. */
function escrever(e: EstadoEditor, letra: Letra | null): EstadoEditor {
  let base = e;
  let conteudo = e.conteudo;
  if (e.noFim) {
    const ultimo = conteudo.compassos.length - 1;
    conteudo = inserirCompasso(conteudo, ultimo);
    base = { ...e, conteudo, selecao: { c: ultimo + 1, i: 0 } };
  }
  const { c, i } = base.selecao;
  const atual = eventoEm(conteudo, c, i);
  const altura = letra
    && alturaMaisProxima(letra, conteudo.compassos[c]!.quintas, midiAnterior(base));
  const som = altura ? { ...SILENCIO, altura } : SILENCIO;
  const novo = ehQuialtera(atual)
    ? definirSom(conteudo, c, i, som)
    : colocar(conteudo, c, i, som, e.figura, e.pontos);
  return avancar({ ...mudar(e, novo), selecao: { c, i }, noFim: false });
}

function mudarDuracao(e: EstadoEditor, figura: Figura, pontos: number): EstadoEditor {
  const { c, i } = e.selecao;
  const atual = eventoEm(e.conteudo, c, i);
  // Em pausas e depois do fim, só escolhe a figura da próxima nota.
  if (atual.tipo === "pausa" || e.noFim) return { ...e, figura, pontos };
  return mudar(e, colocar(e.conteudo, c, i, atual, figura, pontos));
}

function mudarAltura(e: EstadoEditor, f: (a: Altura, quintas: number) => Altura): EstadoEditor {
  const { c, i } = e.selecao;
  const { altura } = eventoEm(e.conteudo, c, i);
  if (!altura) throw new ErroMusical("Selecione uma nota para mudar a altura.");
  const nova = f(altura, e.conteudo.compassos[c]!.quintas);
  if (nova.oitava < 0 || nova.oitava > 9) return e;
  return mudar(e, definirAltura(e.conteudo, c, i, nova));
}

function aplicar(e: EstadoEditor, a: Acao): EstadoEditor {
  const { conteudo, selecao: { c, i } } = e;
  switch (a.tipo) {
    case "selecionar":
      return sincronizar({ ...e, selecao: a.posicao, noFim: false });
    case "mover": {
      if (e.noFim) return a.passos === -1 ? { ...e, noFim: false } : e;
      const destino = vizinho(e, a.passos);
      return destino ? sincronizar({ ...e, selecao: destino }) : e;
    }
    case "letra":
      return escrever(e, a.letra);
    case "trocar": {
      // Muda só o som, sem avançar: a mais próxima da nota atual, ou da anterior numa pausa.
      const { altura } = eventoEm(conteudo, c, i);
      return mudar(e, definirAltura(conteudo, c, i, alturaMaisProxima(
        a.letra, conteudo.compassos[c]!.quintas, altura ? midi(altura) : midiAnterior(e))));
    }
    case "adicionar": {
      const novo = adicionarNota(conteudo, c, i, a.onde);
      const selecao = { c, i: a.onde === "depois" ? i + 1 : i };
      return sincronizar({ ...mudar(e, novo), selecao, noFim: false });
    }
    case "remover":
      return mudar(e, removerNota(conteudo, c, i));
    case "pausa":
      return escrever(e, null);
    case "apagar":
      return mudar(e, definirSom(conteudo, c, i, SILENCIO));
    case "figura":
      return mudarDuracao(e, a.figura, e.pontos);
    case "ponto":
      return mudarDuracao(e, e.figura, e.pontos ? 0 : 1);
    case "acidente":
      return mudarAltura(e, (x) => ({ ...x, alteracao: a.alteracao }));
    case "grau":
      // Uma oitava mantém o acidente; um grau segue a armadura.
      return mudarAltura(e, (x, quintas) => a.passos % 7 === 0
        ? { ...x, oitava: x.oitava + a.passos / 7 }
        : moverGrau(x, a.passos, quintas));
    case "ligadura":
      if (!eventoEm(conteudo, c, i).altura)
        throw new ErroMusical("Selecione uma nota para ligar à seguinte.");
      return mudar(e, alternarLigadura(conteudo, c, i));
    case "tercina":
      return mudar(e, alternarTercina(conteudo, c, i));
    case "digitacao":
      return mudar(e, definirDigitacao(conteudo, c, i, a.digitacao));
    case "inserirCompasso":
      return sincronizar({
        ...mudar(e, inserirCompasso(conteudo, c)), selecao: { c: c + 1, i: 0 }, noFim: false,
      });
    case "removerCompasso":
      return { ...mudar(e, removerCompasso(conteudo, c)), noFim: false };
    case "tonalidade":
      return mudar(e, definirTonalidade(conteudo, a.quintas, a.modo));
    case "bpm":
      return mudar(e, definirBpm(conteudo, a.bpm), "bpm");
    case "texto":
      return mudar(e, {
        ...conteudo, [a.campo]: a.campo === "compositor" && !a.valor.trim() ? null : a.valor,
      }, a.campo);
    case "desfazer": {
      const anterior = e.passado.at(-1);
      return anterior ? sincronizar({
        ...e, conteudo: anterior, passado: e.passado.slice(0, -1),
        futuro: [conteudo, ...e.futuro], campo: null, noFim: false,
      }) : e;
    }
    case "refazer": {
      const [proximo, ...resto] = e.futuro;
      return proximo ? sincronizar({
        ...e, conteudo: proximo, passado: [...e.passado, conteudo], futuro: resto, campo: null,
        noFim: false,
      }) : e;
    }
    case "salvo":
      return { ...e, salvo: a.conteudo, campo: null };
  }
}

export function reduzir(estado: EstadoEditor, acao: Acao): EstadoEditor {
  try {
    const novo = aplicar(estado, acao);
    return novo.aviso ? { ...novo, aviso: null } : novo;
  } catch (erro) {
    if (erro instanceof ErroMusical) return { ...estado, aviso: erro.message };
    throw erro;
  }
}

const TECLAS_FIGURA: Record<string, Figura> = {
  1: "semibreve", 2: "minima", 3: "seminima", 4: "colcheia", 5: "semicolcheia", 6: "fusa",
};

/** Atalhos de teclado do editor. */
export function acaoDaTecla(t: {
  key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean;
}): Acao | null {
  const k = t.key.toLowerCase();
  if (t.altKey) return null;
  if (t.ctrlKey || t.metaKey) {
    if (k === "z") return { tipo: t.shiftKey ? "refazer" : "desfazer" };
    return k === "y" ? { tipo: "refazer" } : null;
  }
  if (/^[a-g]$/.test(k)) return { tipo: "letra", letra: k.toUpperCase() as Letra };
  if (TECLAS_FIGURA[k]) return { tipo: "figura", figura: TECLAS_FIGURA[k] };
  switch (k) {
    case "arrowleft": return { tipo: "mover", passos: -1 };
    case "arrowright": return { tipo: "mover", passos: 1 };
    case "arrowup": return { tipo: "grau", passos: t.shiftKey ? 7 : 1 };
    case "arrowdown": return { tipo: "grau", passos: t.shiftKey ? -7 : -1 };
    case "p": return { tipo: "pausa" };
    case "l": return { tipo: "ligadura" };
    case "t": return { tipo: "tercina" };
    case ".": return { tipo: "ponto" };
    case "-": return { tipo: "acidente", alteracao: -1 };
    case "0": return { tipo: "acidente", alteracao: 0 };
    case "+": case "=": return { tipo: "acidente", alteracao: 1 };
    case "delete": case "backspace": return { tipo: "apagar" };
    default: return null;
  }
}

/** Explica o acidente em relação à armadura. */
export function explicarAcidente(altura: Altura, quintas: number): string | null {
  const daArmadura = alteracaoDaArmadura(altura.letra, quintas);
  if (altura.alteracao !== daArmadura) return "Acidente: diferente da armadura.";
  if (daArmadura === 0) return null;
  return daArmadura > 0 ? "Sustenido que vem da armadura." : "Bemol que vem da armadura.";
}
