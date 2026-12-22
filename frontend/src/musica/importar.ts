/**
 * Lê MusicXML e monta a partitura.
 *
 * Uma foto chega em várias leituras do mesmo papel. Compassos em que elas concordam
 * são aceitos; onde divergem, ou onde a conta não fecha, fica um aviso. Nada é
 * corrigido em silêncio.
 */

import { LETRAS, MIDI_MIN, alteracaoDaArmadura, grau, midi, nomeAltura } from "./alturas";
import { conferirLigaduras } from "./edicao";
import {
  FIGURAS, GRADE, TICKS_SEMINIMA, agrupar, criarPausa, duracaoDoCompasso, nomeDuracao,
  preencherComPausas, pulsoDoCompasso, ticksDaFigura,
} from "./tempo";
import {
  ErroMusical, type Altura, type Andamento, type Compasso, type Conteudo, type Evento, type Modo,
} from "./tipos";

export interface PaginaLida {
  nome: string;
  /** Foto: pode ter erros de reconhecimento. Senão, é um MusicXML do usuário. */
  foto: boolean;
  leituras: string[];
}

export interface Formula { tempos: number; unidade: number }

export interface Aviso {
  /** Nulo quando vale para a partitura toda. */
  compasso: number | null;
  mensagem: string;
}

export interface Importada {
  conteudo: Conteudo;
  avisos: Aviso[];
}

const BPM_PADRAO = 72;
/** Parte mínima dos compassos que precisa concordar com a fórmula escrita. */
const MINIMO_DA_FORMULA = 0.4;
const CUSTO_COMPASSO_AVULSO = 0.55;
const FIGURA_DO_XML: Record<string, Evento["figura"]> = {
  whole: "semibreve", half: "minima", quarter: "seminima", eighth: "colcheia",
  "16th": "semicolcheia", "32nd": "fusa", "64th": "semifusa",
};

const soma = (eventos: Evento[]) => eventos.reduce((s, e) => s + e.duracao, 0);
const duracaoDe = (f: Formula) => duracaoDoCompasso(f.tempos, f.unidade);
const nomeDe = (e: Evento) =>
  `${nomeDuracao(e)}${e.altura ? ` (${nomeAltura(e.altura)})` : " de pausa"}`;

// --- Leitura do XML -----------------------------------------------------------

interface CompassoLido {
  eventos: Evento[];
  /** Pausa que vale o compasso todo, qualquer que seja a fórmula. */
  vazio: boolean;
  formula: Formula | null;
  quintas: number | null;
  modo: Modo | null;
  andamentos: Andamento[];
  mensagens: string[];
  /** Linha da página em que o compasso está. */
  sistema: number;
  /** Graus entre a última clave lida e a de Sol. */
  desvio: number;
  armadura: number;
}

interface Leitura {
  titulo: string | null;
  compositor: string | null;
  compassos: CompassoLido[];
  gerais: string[];
}

const texto = (e: Element | null | undefined, seletor: string) =>
  e?.querySelector(seletor)?.textContent?.trim() || null;
const numero = (e: Element | null | undefined, seletor: string) => {
  const t = texto(e, seletor);
  return t !== null && Number.isFinite(Number(t)) ? Number(t) : null;
};

/** Escreve uma duração qualquer como figuras ligadas; nulo se não couber na grade. */
function decompor(ticks: number, altura: Altura | null, ligada: boolean): Evento[] | null {
  const partes: Evento[] = [];
  let resto = ticks;
  while (resto >= GRADE) {
    const opcoes = [1, 0].flatMap((pontos) => FIGURAS.slice(0, pontos ? 6 : 7)
      .map((figura) => criarPausa(0, figura, pontos)));
    const maior = opcoes.filter((e) => e.duracao <= resto)
      .reduce((a, b) => (b.duracao > a.duracao ? b : a));
    partes.push({ ...maior, tipo: altura ? "nota" : "pausa", altura, ligada: altura !== null });
    resto -= maior.duracao;
  }
  if (resto !== 0 || !partes.length) return null;
  partes[partes.length - 1]!.ligada = ligada;
  return partes;
}

function lerNota(nota: Element, ticks: number, altura: Altura | null): Evento[] | null {
  const ligada = altura !== null && nota.querySelector('tie[type="start"], tied[type="start"]') !== null;
  const figura = FIGURA_DO_XML[texto(nota, "type") ?? ""];
  if (figura) {
    const pontos = nota.querySelectorAll(":scope > dot").length;
    const quialtera: [number, number] = [
      numero(nota, "time-modification > actual-notes") ?? 1,
      numero(nota, "time-modification > normal-notes") ?? 1,
    ];
    try {
      return [{
        inicio: 0, duracao: ticksDaFigura(figura, pontos, quialtera), figura, pontos, quialtera,
        tipo: altura ? "nota" : "pausa", altura, ligada, digitacao: null,
      }];
    } catch (e) {
      if (!(e instanceof ErroMusical)) throw e;
    }
  }
  return decompor(ticks, altura, ligada);
}

/** Graus entre a clave lida e a de Sol, para a mesma posição na pauta. */
function desvioDaClave(clave: Element): number {
  const [referencia, linhaPadrao] = { G: [32, 2], F: [24, 4], C: [28, 3] }[
    texto(clave, "sign") ?? ""] ?? [32, 2];
  const meio = referencia! + (3 - (numero(clave, "line") ?? linhaPadrao!)) * 2;
  return 34 - meio - 7 * (numero(clave, "clef-octave-change") ?? 0);
}

/** Relê a nota na clave de Sol, mantendo acidentes fora da armadura. */
function deslocar(a: Altura, graus: number, quintas: number): Altura {
  const g = grau(a) + graus;
  const letra = LETRAS[g % 7]!;
  const acidente = a.alteracao !== alteracaoDaArmadura(a.letra, quintas);
  return {
    letra, oitava: Math.floor(g / 7),
    alteracao: acidente ? a.alteracao : alteracaoDaArmadura(letra, quintas),
  };
}

function lerAndamento(direcao: Element): Omit<Andamento, "tick"> | null {
  const metronomo = direcao.querySelector("metronome");
  const figura = FIGURA_DO_XML[texto(metronomo, "beat-unit") ?? ""];
  const bpm = Number(/\d+(\.\d+)?/.exec(texto(metronomo, "per-minute") ?? "")?.[0] ?? NaN);
  if (figura && bpm > 0)
    return { bpm, pulso: ticksDaFigura(figura, metronomo!.querySelector("beat-unit-dot") ? 1 : 0) };
  const som = direcao.matches("sound[tempo]") ? direcao : direcao.querySelector("sound[tempo]");
  const porMinuto = Number(som?.getAttribute("tempo") ?? NaN);
  return porMinuto > 0 ? { bpm: porMinuto, pulso: TICKS_SEMINIMA } : null;
}

/**
 * Violino usa sempre a clave de Sol; outra, numa foto, é erro de leitura. A exportação
 * não diz em que linha o erro termina, então só valem as linhas com notas mais graves
 * que o Sol solto, impossíveis no violino.
 */
function corrigirClaves(compassos: CompassoLido[]): void {
  for (const sistema of new Set(compassos.map((c) => c.sistema))) {
    const linha = compassos.filter((c) => c.sistema === sistema);
    if (!linha.some((c) => c.eventos.some((e) => e.altura && midi(e.altura) < MIDI_MIN))) continue;
    for (const c of linha) {
      if (!c.desvio) continue;
      for (const e of c.eventos) if (e.altura) e.altura = deslocar(e.altura, c.desvio, c.armadura);
      c.mensagens.push("Uma clave que não é a de Sol foi lida aqui. Usei a de Sol.");
    }
  }
}

interface Voz { eventos: Evento[]; fim: number }

function escolherParte(raiz: Element, gerais: string[]): Element {
  const partes = [...raiz.children].filter((e) => e.tagName === "part");
  if (!partes.length) throw new ErroMusical("O arquivo não tem nenhuma parte musical.");
  const nome = (p: Element) =>
    texto([...raiz.querySelectorAll("score-part")].find((s) => s.id === p.id), "part-name") ?? "";
  const notas = (p: Element) => p.querySelectorAll("note > pitch").length;
  const violinos = partes.filter((p) => /viol[ií]n|vln/i.test(nome(p)) && notas(p) > 0);
  const escolhida = violinos[0] ?? partes.reduce((a, b) => (notas(b) > notas(a) ? b : a));
  if (partes.length > 1)
    gerais.push(`O arquivo tem ${partes.length} partes. Importei só "${nome(escolhida) || "a principal"}".`);
  return escolhida;
}

function lerMusicXml(xml: string, foto: boolean): Leitura {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const raiz = doc.documentElement;
  if (doc.querySelector("parsererror") || raiz.tagName !== "score-partwise")
    throw new ErroMusical("O MusicXML está danificado.");
  const gerais: string[] = [];
  const parte = escolherParte(raiz, gerais);
  if (parte.querySelector("repeat, ending, sound[dacapo], sound[dalsegno]"))
    gerais.push("Há sinais de repetição. Eles ainda não são aplicados: a música toca uma vez, do início ao fim.");
  if (parte.querySelector("staves") && (numero(parte, "staves") ?? 1) > 1)
    gerais.push("A parte tem mais de uma pauta. Importei só a de cima.");
  if (parte.querySelector("dynamics, wedge, harmony, articulations, ornaments, up-bow, down-bow"))
    gerais.push("Arcadas, dinâmicas, articulações e cifras não são importadas. Elas continuam visíveis no original.");

  let divisoes = 1;
  let quintas = 0;
  let desvio = 0;
  let sistema = 0;
  const compassos = [...parte.children].filter((e) => e.tagName === "measure").map((m): CompassoLido => {
    const lido: CompassoLido = {
      eventos: [], vazio: false, formula: null, quintas: null, modo: null, andamentos: [], mensagens: [],
      sistema: 0, desvio: 0, armadura: 0,
    };
    const dizer = (mensagem: string) => {
      if (!lido.mensagens.includes(mensagem)) lido.mensagens.push(mensagem);
    };
    const vozes = new Map<string, Voz>();
    const emTicks = (valor: number) => Math.round((valor * TICKS_SEMINIMA) / divisoes);
    let cursor = 0;
    let ultimo: { voz: Voz; indice: number } | null = null;

    for (const e of m.children) {
      const duracao = emTicks(numero(e, ":scope > duration") ?? 0);
      if (e.tagName === "print") {
        if (e.matches("[new-system=yes], [new-page=yes]")) sistema++;
      } else if (e.tagName === "attributes") {
        divisoes = numero(e, "divisions") || divisoes;
        const beats = texto(e, "time > beats");
        if (beats)
          lido.formula = {
            tempos: beats.split("+").reduce((s, x) => s + Number(x), 0),
            unidade: numero(e, "time > beat-type") ?? 4,
          };
        const armadura = numero(e, "key > fifths");
        if (armadura !== null) {
          quintas = Math.max(-7, Math.min(7, armadura));
          lido.quintas = quintas;
          const modo = texto(e, "key > mode");
          lido.modo = modo === "major" ? "maior" : modo === "minor" ? "menor" : null;
        }
        const clave = [...e.querySelectorAll("clef")]
          .filter((c) => (c.getAttribute("number") ?? "1") === "1").at(-1);
        if (clave) desvio = desvioDaClave(clave);
      } else if (e.tagName === "backup") {
        cursor -= duracao;
      } else if (e.tagName === "forward") {
        cursor += duracao;
      } else if (e.tagName === "direction" || e.tagName === "sound") {
        const a = lerAndamento(e);
        if (a) lido.andamentos.push({ ...a, tick: Math.max(0, cursor) });
      } else if (e.tagName === "note") {
        if (e.querySelector(":scope > grace, :scope > cue")) {
          dizer("Apojatura não importada.");
          continue;
        }
        const acorde = e.querySelector(":scope > chord") !== null;
        const inicio = cursor;
        if (!acorde) cursor += duracao;
        if ((numero(e, ":scope > staff") ?? 1) > 1) continue;
        let altura: Altura | null = null;
        const pitch = e.querySelector(":scope > pitch");
        if (pitch) {
          altura = {
            letra: texto(pitch, "step") as Altura["letra"],
            alteracao: Math.max(-2, Math.min(2, Math.round(numero(pitch, "alter") ?? 0))),
            oitava: numero(pitch, "octave") ?? 4,
          };
        } else if (!e.querySelector(":scope > rest")) {
          dizer("Nota sem altura definida trocada por pausa.");
        }
        if (acorde) {
          dizer("Acorde: importei só a nota mais aguda.");
          const alvo: Evento | undefined = ultimo?.voz.eventos[ultimo.indice];
          if (alvo?.altura && altura && midi(altura) > midi(alvo.altura)) alvo.altura = altura;
          continue;
        }
        const id = texto(e, ":scope > voice") ?? "1";
        const voz = vozes.get(id) ?? { eventos: [], fim: 0 };
        vozes.set(id, voz);
        if (inicio - voz.fim >= GRADE) {
          const pausas = decompor(inicio - voz.fim, null, false);
          if (pausas) {
            voz.eventos.push(...pausas);
            if (foto) dizer("Havia um espaço sem nota nem pausa. Completei com pausa.");
          }
        }
        if (!altura && e.querySelector(':scope > rest[measure="yes"]')) lido.vazio = true;
        const novos = lerNota(e, duracao, altura);
        if (!novos) {
          dizer("Uma duração não reconhecida ficou de fora.");
          continue;
        }
        ultimo = { voz, indice: voz.eventos.length };
        voz.eventos.push(...novos);
        voz.fim = Math.max(voz.fim, inicio + duracao);
      }
    }
    const comNotas = [...vozes.values()].filter((v) => v.eventos.some((x) => x.altura));
    if (comNotas.length > 1) dizer("Há mais de uma voz. Importei só a que tem mais notas.");
    const notas = (v: Voz) => soma(v.eventos.filter((x) => x.altura));
    const principal = (comNotas.length ? comNotas : [...vozes.values()])
      .reduce<Voz | null>((a, b) => (a && notas(a) >= notas(b) ? a : b), null);
    lido.eventos = principal?.eventos ?? [];
    Object.assign(lido, { sistema, desvio, armadura: quintas });
    // A pausa de semibreve sozinha vale o compasso inteiro em qualquer fórmula.
    const unico = lido.eventos.length === 1 ? lido.eventos[0]! : null;
    lido.vazio = !lido.eventos.some((x) => x.altura)
      && (lido.vazio || !unico && !lido.eventos.length || unico?.figura === "semibreve");
    return lido;
  });
  if (!compassos.length) throw new ErroMusical("O arquivo não tem compassos.");
  if (foto) corrigirClaves(compassos);
  return {
    titulo: texto(raiz, "movement-title") ?? texto(raiz, "work > work-title"),
    compositor: texto(raiz, 'identification > creator[type="composer"]'),
    compassos, gerais,
  };
}

// --- Fórmula de compasso ------------------------------------------------------

function maisComum<T>(itens: T[], chave: (x: T) => string | number): T | undefined {
  const grupos = new Map<string | number, T[]>();
  for (const x of itens) grupos.set(chave(x), [...(grupos.get(chave(x)) ?? []), x]);
  return [...grupos.values()].reduce<T[]>((a, b) => (b.length > a.length ? b : a), [])[0];
}

/** Notas que atravessam um pulso sem começar nele: poucas quando o pulso é o certo. */
function atravessam(compassos: Evento[][], pulso: number): number {
  let n = 0;
  for (const eventos of compassos) {
    let t = 0;
    for (const e of eventos) {
      if (t % pulso !== 0 && (t % pulso) + e.duracao > pulso) n++;
      t += e.duracao;
    }
  }
  return n;
}

function deduzirFormula(ticks: number, exemplos: Evento[][]): Formula {
  const comuns: Formula[] = [
    [4, 4], [3, 4], [2, 4], [6, 8], [12, 8], [9, 8], [3, 8], [6, 4], [5, 4],
  ].map(([tempos, unidade]) => ({ tempos: tempos!, unidade: unidade! }));
  const opcoes = comuns.filter((f) => duracaoDe(f) === ticks);
  if (opcoes.length) {
    const custo = (f: Formula) => atravessam(exemplos, pulsoDoCompasso(f.tempos, f.unidade));
    return opcoes.reduce((a, b) => (custo(b) < custo(a) ? b : a));
  }
  for (const unidade of [4, 8, 16]) {
    const tempos = (ticks * unidade) / (4 * TICKS_SEMINIMA);
    if (Number.isInteger(tempos) && tempos >= 1 && tempos <= 32) return { tempos, unidade };
  }
  return { tempos: 4, unidade: 4 };
}

function decidirFormula(
  leituras: Leitura[], foto: boolean, herdada: Formula | null, gerais: string[],
): Formula {
  const escritas = leituras.flatMap((l) => l.compassos[0]!.formula ?? []);
  const escrita = maisComum(escritas, (f) => `${f.tempos}/${f.unidade}`) ?? herdada;
  if (!foto && escrita) return escrita;
  const cheios = leituras.flatMap((l) => l.compassos.filter((c) => !c.vazio).map((c) => c.eventos));
  const parcela = (ticks: number) =>
    cheios.filter((c) => soma(c) === ticks).length / Math.max(1, cheios.length);
  const comum = soma(maisComum(cheios, soma) ?? []);
  if (escrita && (parcela(duracaoDe(escrita)) >= MINIMO_DA_FORMULA || parcela(comum) < MINIMO_DA_FORMULA))
    return escrita;
  const deduzida = deduzirFormula(comum, cheios.filter((c) => soma(c) === comum));
  gerais.push(
    `${escrita ? "A fórmula de compasso lida não combina com as notas" : "A fórmula de compasso não foi reconhecida"}. `
    + `Pela soma das durações, usei ${deduzida.tempos}/${deduzida.unidade}. Confira no original.`);
  return deduzida;
}

// --- Compassos que não fecham -------------------------------------------------

interface CompassoPronto {
  eventos: Evento[];
  duracao: number;
  formula: Formula;
  /** 2 = fechou como lido; 1 = fechou com conserto; 0 = não fechou. */
  confianca: 0 | 1 | 2;
  mensagens: string[];
  /** Compasso lido que deu origem a este, para armadura e andamento. */
  origem: number;
  primeiro: boolean;
}

/** Divide em compassos exatos; nulo se alguma nota atravessar a divisão. */
function dividir(eventos: Evento[], duracao: number): Evento[][] | null {
  const partes: Evento[][] = [[]];
  let t = 0;
  for (const e of eventos) {
    if (t === duracao) {
      partes.push([]);
      t = 0;
    }
    partes.at(-1)!.push(e);
    t += e.duracao;
    if (t > duracao) return null;
  }
  return t === duracao ? partes : null;
}

const assinatura = (eventos: Evento[]) => eventos
  .map((e) => `${e.altura ? midi(e.altura) : "p"}:${e.duracao}${e.ligada ? "~" : ""}`);

/** Uma única figura sobrando: sem ela, tudo fecha. Com mais de uma opção, não escolhe. */
function retirarSobra(eventos: Evento[], duracao: number) {
  const opcoes = new Map<string, { partes: Evento[][]; retirado: Evento }>();
  eventos.forEach((retirado, i) => {
    const resto = eventos.filter((_, k) => k !== i);
    const partes = resto.length ? dividir(resto, duracao) : null;
    if (partes) opcoes.set(assinatura(resto).join(), { partes, retirado });
  });
  return opcoes.size === 1 ? [...opcoes.values()][0]! : null;
}

function fecharQuialteras(eventos: Evento[]): Evento[] {
  return agrupar(eventos).flatMap((grupo) => {
    const completo = [...grupo];
    const modelo = grupo.at(-1)!;
    for (let k = 0; soma(completo) % GRADE !== 0 && k < 64; k++)
      completo.push({ ...modelo, tipo: "pausa", altura: null, ligada: false });
    return completo;
  });
}

/** Distribui o que não coube, sem perder notas. */
function repartir(eventos: Evento[], duracao: number): Evento[][] {
  const partes: Evento[][] = [[]];
  for (const e of eventos) {
    const pedacos = e.duracao <= duracao ? [e]
      : Array.from({ length: Math.ceil(e.duracao / duracao) }, (_, k) =>
        Math.min(duracao, e.duracao - k * duracao))
        .flatMap((t, k, todos) => decompor(t, e.altura, e.altura !== null
          && (k < todos.length - 1 || e.ligada)) ?? []);
    for (const p of pedacos) {
      if (soma(partes.at(-1)!) + p.duracao > duracao) partes.push([]);
      partes.at(-1)!.push(p);
    }
  }
  return partes;
}

function ajustar(
  lido: CompassoLido, k: number, total: number, formula: Formula, foto: boolean, anacruse: number,
): CompassoPronto[] {
  const duracao = duracaoDe(formula);
  const medida = { ...formula, duracao };
  const montar = (
    partes: Evento[][], confianca: 0 | 1 | 2, aviso?: string, tamanho = duracao,
  ): CompassoPronto[] => partes.map((eventos, i) => ({
    eventos, duracao: tamanho, formula, confianca, origem: k, primeiro: i === 0,
    mensagens: [...(aviso ? [aviso] : []), ...(i === 0 ? lido.mensagens : [])],
  }));
  const completar = (eventos: Evento[]) => {
    const fim = soma(eventos);
    return fim < duracao ? [...eventos, ...preencherComPausas(fim, duracao, medida)] : eventos;
  };

  if (lido.vazio) return montar([preencherComPausas(0, duracao, medida)], 2);
  const eventos = fecharQuialteras(lido.eventos);
  const quialteraAberta = eventos.length !== lido.eventos.length;
  const ticks = soma(eventos);
  if (ticks === duracao)
    return quialteraAberta
      ? montar([eventos], 0, "Uma quiáltera estava incompleta. Completei com pausa.")
      : montar([eventos], 2);
  if (ticks < duracao) {
    if (k === 0 && total > 1)
      return montar([eventos], foto ? 1 : 2,
        foto ? "Compasso inicial incompleto. Tratei como anacruse; confira se não falta nota." : undefined, ticks);
    if (!foto || (k === total - 1 && anacruse > 0 && ticks + anacruse === duracao))
      return montar([eventos], 2, undefined, ticks);
    return montar([completar(eventos)], 0, "As durações não completam o compasso. Preenchi o final com pausa.");
  }
  if (foto) {
    const exatas = dividir(eventos, duracao);
    if (exatas) return montar(exatas, 1, "Uma barra de compasso não foi reconhecida. Dividi pela duração.");
    const sobra = retirarSobra(eventos, duracao);
    if (sobra) {
      const divisao = sobra.partes.length > 1 ? " e dividi numa barra não reconhecida" : "";
      return montar(sobra.partes, 1,
        `Sobrava uma ${nomeDe(sobra.retirado)}. Retirei essa figura${divisao}.`);
    }
  }
  return montar(repartir(eventos, duracao).map(completar), 0,
    "As durações passam do compasso. Separei o excesso em outro compasso.");
}

function ajustarLeitura(leitura: Leitura, inicial: Formula, foto: boolean): CompassoPronto[] {
  let formula = inicial;
  const primeiro = soma(leitura.compassos[0]!.eventos);
  const anacruse = primeiro < duracaoDe(inicial) ? primeiro : 0;
  return leitura.compassos.flatMap((c, k) => {
    // Numa foto, uma fórmula nova só vale se as notas do compasso a confirmarem.
    if (k > 0 && c.formula && (!foto || soma(c.eventos) === duracaoDe(c.formula))) formula = c.formula;
    return ajustar(c, k, leitura.compassos.length, formula, foto, anacruse);
  });
}

// --- Comparação entre leituras ------------------------------------------------

function semelhanca(a: string[], b: string[]): number {
  let linha = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const nova = [0];
    b.forEach((y, j) => nova.push(x === y ? linha[j]! + 1 : Math.max(linha[j + 1]!, nova[j]!)));
    linha = nova;
  }
  return linha[b.length]! / Math.max(1, a.length, b.length);
}

/** Para cada compasso da base, o correspondente na outra leitura (ou -1). */
function alinhar(base: string[][], outra: string[][]): number[] {
  const custo = Array.from({ length: base.length + 1 }, () => new Float64Array(outra.length + 1));
  for (let i = 0; i <= base.length; i++)
    for (let j = 0; j <= outra.length; j++) {
      if (!i || !j) custo[i]![j] = (i + j) * CUSTO_COMPASSO_AVULSO;
      else custo[i]![j] = Math.min(
        custo[i - 1]![j - 1]! + 1 - semelhanca(base[i - 1]!, outra[j - 1]!),
        custo[i - 1]![j]! + CUSTO_COMPASSO_AVULSO, custo[i]![j - 1]! + CUSTO_COMPASSO_AVULSO);
    }
  const pares = new Array<number>(base.length).fill(-1);
  let i = base.length;
  let j = outra.length;
  while (i && j) {
    if (custo[i]![j] === custo[i - 1]![j]! + CUSTO_COMPASSO_AVULSO) i--;
    else if (custo[i]![j] === custo[i]![j - 1]! + CUSTO_COMPASSO_AVULSO) j--;
    else pares[--i] = --j;
  }
  return pares;
}

/** Junta as leituras, compasso a compasso, e marca onde elas não concordam. */
function comparar(leituras: CompassoPronto[][]): { base: number; compassos: CompassoPronto[] } {
  const media = (l: CompassoPronto[]) => l.reduce((s, c) => s + c.confianca, 0) / l.length;
  const base = leituras.reduce((m, l, k) => (media(l) > media(leituras[m]!) ? k : m), 0);
  const assinaturas = leituras.map((l) => l.map((c) => assinatura(c.eventos)));
  const outras = leituras.flatMap((l, k) =>
    k === base ? [] : [{ l, pares: alinhar(assinaturas[base]!, assinaturas[k]!) }]);

  const compassos = leituras[base]!.map((atual, i) => {
    const versoes = [atual, ...outras.flatMap(({ l, pares }) => l[pares[i]!] ?? [])]
      .filter((v) => v === atual || v.duracao === atual.duracao);
    const grupos = new Map<string, { peso: number; votos: number; versao: CompassoPronto }>();
    for (const v of versoes) {
      const chave = assinatura(v.eventos).join();
      const g = grupos.get(chave) ?? { peso: 0, votos: 0, versao: v };
      g.peso += 1 + v.confianca;
      g.votos++;
      if (v.confianca > g.versao.confianca) g.versao = v;
      grupos.set(chave, g);
    }
    const melhor = [...grupos.values()].reduce((a, b) => (b.peso > a.peso ? b : a));
    const seguro = melhor.votos > 1 && melhor.versao.confianca === 2
      && [...grupos.values()].every((g) => g === melhor || g.versao.confianca === 0);
    const mensagens = [...melhor.versao.mensagens];
    if (!seguro && (grupos.size > 1 || versoes.length < leituras.length))
      mensagens.push("As leituras da imagem não concordam neste compasso.");
    return {
      ...melhor.versao, mensagens, formula: atual.formula, origem: atual.origem, primeiro: atual.primeiro,
    };
  });
  return { base, compassos };
}

// --- Montagem -----------------------------------------------------------------

/** Entre leituras do mesmo texto, a que tem menos números e símbolos soltos. */
function melhorTexto(opcoes: (string | null)[]): string | null {
  const ruido = (s: string) => s.replace(/[\p{L}\p{M}\s.,'’()&-]/gu, "").length;
  const validas = opcoes.filter((s): s is string => s !== null);
  if (!validas.length) return null;
  const menor = Math.min(...validas.map(ruido));
  return maisComum(validas.filter((s) => ruido(s) === menor), (s) => s)!
    .replace(/\s+/g, " ").slice(0, 200).trim() || null;
}

/** Sem o modo escrito: menor se a última nota for a tônica da relativa menor. */
function deduzirModo(eventos: Evento[], quintas: number): Modo {
  const ultima = eventos.filter((e) => e.altura).at(-1);
  const tonicaMenor = (((quintas * 7 + 9) % 12) + 12) % 12;
  return ultima && midi(ultima.altura!) % 12 === tonicaMenor ? "menor" : "maior";
}

export function importar(
  paginas: PaginaLida[], tituloReserva: string, formulaEscolhida: Formula | null = null,
): Importada {
  const avisos: Aviso[] = [];
  const compassos: Compasso[] = [];
  const andamentos: Andamento[] = [];
  let formula = formulaEscolhida;
  let quintas = 0;
  let modo: Modo | null = null;
  let titulo: string | null = null;
  let compositor: string | null = null;
  let tick = 0;

  for (const pagina of paginas) {
    const gerais: string[] = [];
    if (!pagina.leituras.length) {
      avisos.push({ compasso: null, mensagem: `"${pagina.nome}" não pôde ser lida e ficou de fora.` });
      continue;
    }
    const leituras = pagina.leituras.map((x) => lerMusicXml(x, pagina.foto));
    const inicial = formulaEscolhida ?? decidirFormula(leituras, pagina.foto, formula, gerais);
    const { base, compassos: prontos } = comparar(
      leituras.map((l) => ajustarLeitura(l, inicial, pagina.foto)));
    const escolhida = leituras[base]!;
    gerais.push(...escolhida.gerais);

    const titulos = leituras.map((l) => l.titulo);
    if (titulo === null) {
      titulo = melhorTexto(titulos);
      if (titulo && new Set(titulos).size > 1)
        gerais.push("O título teve leituras diferentes. Confira se está certo.");
    }
    compositor ??= melhorTexto(leituras.map((l) => l.compositor));

    const armadura = maisComum(leituras.flatMap((l) => l.compassos[0]!.quintas ?? []), (q) => q);
    prontos.forEach((c, i) => {
      const lido = escolhida.compassos[c.origem]!;
      if (c.primeiro) {
        const nova = i === 0 ? armadura : lido.quintas;
        if (nova !== undefined && nova !== null) quintas = nova;
        modo = lido.modo ?? modo;
        for (const a of lido.andamentos) {
          const quando = tick + Math.min(a.tick, c.duracao - 1);
          if (quando > (andamentos.at(-1)?.tick ?? -1))
            andamentos.push({ ...a, tick: quando, bpm: Math.max(20, Math.min(300, Math.round(a.bpm))) });
        }
      }
      let inicio = 0;
      const eventos = c.eventos.map((e): Evento => {
        const novo = { ...e, inicio };
        inicio += e.duracao;
        return novo;
      });
      avisos.push(...c.mensagens.map((mensagem) => ({ compasso: compassos.length, mensagem })));
      compassos.push({
        ...c.formula, quintas, modo: modo ?? "maior", duracao: c.duracao, eventos,
      });
      tick += c.duracao;
    });
    formula = prontos.at(-1)!.formula;
    avisos.push(...gerais.filter((g) => !avisos.some((a) => a.mensagem === g))
      .map((mensagem) => ({ compasso: null, mensagem })));
  }
  if (!compassos.some((c) => c.eventos.some((e) => e.altura)))
    throw new ErroMusical("Nenhuma nota foi encontrada nos arquivos enviados.");

  const conferidos = conferirLigaduras(compassos);
  conferidos.forEach((c, k) => {
    if (c !== compassos[k])
      avisos.push({ compasso: k, mensagem: "Uma ligadura sem nota igual em seguida foi retirada." });
  });
  if (modo === null) {
    const deduzido = deduzirModo(conferidos.flatMap((c) => c.eventos), quintas);
    for (const c of conferidos) c.modo = deduzido;
  }
  if (!andamentos.length) {
    avisos.push({ compasso: null, mensagem: `O andamento não está escrito ou não foi reconhecido. Usei ${BPM_PADRAO} BPM.` });
    andamentos.push({
      tick: 0, bpm: BPM_PADRAO, pulso: pulsoDoCompasso(conferidos[0]!.tempos, conferidos[0]!.unidade),
    });
  }
  andamentos[0]!.tick = 0;
  if (titulo === null) {
    titulo = tituloReserva.trim().slice(0, 200) || "Partitura importada";
    avisos.push({ compasso: null, mensagem: "O título não foi reconhecido. Usei o nome do arquivo." });
  }
  avisos.sort((a, b) => (a.compasso ?? -1) - (b.compasso ?? -1));
  return { conteudo: { titulo, compositor, andamentos, compassos: conferidos }, avisos };
}
