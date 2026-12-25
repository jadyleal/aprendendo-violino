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

/** Onde o compasso está na foto. */
export interface Lugar {
  pagina: number;
  linha: number;
  /** Onde começa e termina na linha, de 0 a 1. */
  inicio: number;
  fim: number;
}

export interface Importada {
  conteudo: Conteudo;
  /** Um por compasso; nulo quando a foto não foi lida linha por linha. */
  lugares: (Lugar | null)[];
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

/** Começo e fim na linha da página, de 0 a 1. */
type Faixa = readonly [number, number];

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
  /** Armadura em que as alterações das notas foram escritas. */
  armadura: number;
  /** Vozes ou notas sobrepostas, que numa partitura de violino costumam ser erro de leitura. */
  duvidoso: boolean;
  /** Linha da página que o reconhecimento não conseguiu ler. */
  perdido: boolean;
  /** Largura no desenho; depois de ler a linha toda, vira a faixa que ocupa nela. */
  largura: number | null;
  faixa: Faixa | null;
}

interface Leitura {
  titulo: string | null;
  compositor: string | null;
  compassos: CompassoLido[];
  gerais: string[];
  /** Cada linha da página foi lida em separado, com a própria clave e armadura. */
  porLinhas: boolean;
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
function corrigirClaves(compassos: CompassoLido[], porLinhas: boolean): void {
  if (porLinhas) {
    // Aqui se sabe em que linha está o erro; as outras leituras confirmam as notas.
    for (const c of compassos)
      if (c.desvio)
        for (const e of c.eventos) if (e.altura) e.altura = deslocar(e.altura, c.desvio, c.armadura);
    return;
  }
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

/** Converte as larguras em posições na linha, quando todas foram informadas. */
function medirFaixas(compassos: CompassoLido[]): void {
  for (const sistema of new Set(compassos.map((c) => c.sistema))) {
    const linha = compassos.filter((c) => c.sistema === sistema);
    if (linha.some((c) => c.largura === null)) continue;
    const total = linha.reduce((s, c) => s + c.largura!, 0);
    let x = 0;
    for (const c of linha) c.faixa = [x / total, (x += c.largura!) / total];
  }
}

interface Voz { eventos: Evento[]; fim: number }

/**
 * Uma melodia só, que o reconhecimento separou em vozes: a mesma nota aparece em mais de
 * uma, no mesmo instante. Nulo se houver notas diferentes soando juntas.
 */
function unirVozes(vozes: Voz[]): Evento[] | null {
  const notas = vozes.flatMap((v) => {
    let t = 0;
    return v.eventos.flatMap((evento) => {
      const inicio = t;
      t += evento.duracao;
      return evento.altura ? [{ inicio, evento }] : [];
    });
  }).sort((a, b) => a.inicio - b.inicio);
  const unidas: Evento[] = [];
  let fim = 0;
  let anterior = -1;
  for (const { inicio, evento } of notas) {
    const ultima = unidas.at(-1);
    if (inicio === anterior && ultima && midi(ultima.altura!) === midi(evento.altura!)
      && ultima.duracao === evento.duracao) continue;
    if (inicio < fim) return null;
    const pausas = inicio > fim ? decompor(inicio - fim, null, false) : [];
    if (!pausas) return null;
    unidas.push(...pausas, evento);
    anterior = inicio;
    fim = inicio + evento.duracao;
  }
  return unidas;
}

/** Os compassos da parte do violino. */
function escolherCompassos(raiz: Element, foto: boolean, gerais: string[]): Element[] {
  const partes = [...raiz.children].filter((e) => e.tagName === "part");
  if (!partes.length) throw new ErroMusical("O arquivo não tem nenhuma parte musical.");
  const nome = (p: Element) =>
    texto([...raiz.querySelectorAll("score-part")].find((s) => s.id === p.id), "part-name") ?? "";
  const notas = (p: Element) => p.querySelectorAll("note > pitch").length;
  const medidas = (p: Element) => [...p.children].filter((e) => e.tagName === "measure");
  if (foto && partes.length > 1) {
    // "Violin" na primeira linha e "Vln." nas outras viram duas partes, que nunca tocam juntas.
    const todas = partes.map(medidas);
    const colunas = todas[0]!.map((_, k) => todas.flatMap((p) => p[k] ?? []));
    if (colunas.every((c) => c.filter((m) => notas(m) > 0).length <= 1))
      return colunas.map((c) => c.find((m) => notas(m) > 0) ?? c[0]!);
  }
  const violinos = partes.filter((p) => /viol[ií]n|vln/i.test(nome(p)) && notas(p) > 0);
  const escolhida = violinos[0] ?? partes.reduce((a, b) => (notas(b) > notas(a) ? b : a));
  if (partes.length > 1)
    gerais.push(`O arquivo tem ${partes.length} partes. Importei só "${nome(escolhida) || "a principal"}".`);
  return medidas(escolhida);
}

/** Divisões da semínima em vigor em cada compasso; cada parte tem a sua contagem. */
function lerDivisoes(raiz: Element): Map<Element, number> {
  const mapa = new Map<Element, number>();
  for (const parte of raiz.querySelectorAll("part")) {
    let atual = 1;
    for (const m of parte.children) {
      mapa.set(m, atual);
      for (const d of m.querySelectorAll("attributes > divisions")) atual = Number(d.textContent) || atual;
    }
  }
  return mapa;
}

function lerMusicXml(xml: string, foto: boolean): Leitura {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const raiz = doc.documentElement;
  if (doc.querySelector("parsererror") || raiz.tagName !== "score-partwise")
    throw new ErroMusical("O MusicXML está danificado.");
  const gerais: string[] = [];
  const porLinhas = foto && raiz.hasAttribute("por-linhas");
  const medidas = escolherCompassos(raiz, foto, gerais);
  const ha = (seletor: string) => medidas.some((m) => m.querySelector(seletor));
  if (ha("repeat, ending, sound[dacapo], sound[dalsegno]"))
    gerais.push("Há sinais de repetição. Eles ainda não são aplicados: a música toca uma vez, do início ao fim.");
  if (medidas.some((m) => (numero(m, "staves") ?? 1) > 1))
    gerais.push("A parte tem mais de uma pauta. Importei só a de cima.");
  if (ha("dynamics, wedge, harmony, articulations, ornaments, up-bow, down-bow"))
    gerais.push("Arcadas, dinâmicas, articulações e cifras não são importadas. Elas continuam visíveis no original.");

  const divisoesDe = lerDivisoes(raiz);
  let quintas = 0;
  let desvio = 0;
  let sistema = 0;
  const compassos = medidas.map((m): CompassoLido => {
    let divisoes = divisoesDe.get(m) ?? 1;
    const lido: CompassoLido = {
      eventos: [], vazio: false, formula: null, quintas: null, modo: null, andamentos: [], mensagens: [],
      sistema: 0, desvio: 0, armadura: 0, duvidoso: false, perdido: m.hasAttribute("linha-nao-lida"),
      largura: Number(m.getAttribute("width")) || null, faixa: null,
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
        if (!e.matches("[new-system=yes], [new-page=yes]")) continue;
        sistema++;
        if (porLinhas) desvio = quintas = 0;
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
        lido.duvidoso ||= foto;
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
          lido.duvidoso ||= foto;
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
    const unidas = foto && comNotas.length > 1 ? unirVozes(comNotas) : null;
    if (comNotas.length > 1 && !unidas) dizer("Há mais de uma voz. Importei só a que tem mais notas.");
    const notas = (v: Voz) => soma(v.eventos.filter((x) => x.altura));
    const principal = (comNotas.length ? comNotas : [...vozes.values()])
      .reduce<Voz | null>((a, b) => (a && notas(a) >= notas(b) ? a : b), null);
    lido.eventos = unidas ?? principal?.eventos ?? [];
    Object.assign(lido, { sistema, desvio, armadura: quintas });
    // A pausa de semibreve sozinha vale o compasso inteiro em qualquer fórmula.
    const unico = lido.eventos.length === 1 ? lido.eventos[0]! : null;
    if (foto && !lido.eventos.length) {
      lido.duvidoso = true;
      dizer("Nada foi reconhecido neste compasso. Confira se ele existe no original.");
    }
    lido.vazio = !lido.eventos.some((x) => x.altura)
      && (lido.vazio || !unico && !lido.eventos.length || unico?.figura === "semibreve");
    return lido;
  });
  if (!compassos.length) throw new ErroMusical("O arquivo não tem compassos.");
  if (foto) corrigirClaves(compassos, porLinhas);
  if (foto) medirFaixas(compassos);
  return {
    titulo: texto(raiz, "movement-title") ?? texto(raiz, "work > work-title"),
    compositor: texto(raiz, 'identification > creator[type="composer"]'),
    compassos, gerais, porLinhas,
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

// --- Linhas da página ---------------------------------------------------------

/** Compassos de cada leitura em uma linha; nulo quando a leitura não serve ali. */
type LinhaLida = (CompassoLido[] | null)[];

/**
 * Separa as leituras por linha da página. A da página inteira pode ter perdido alguma
 * linha: as notas dizem a qual cada uma corresponde. Sem leituras por linha, a página
 * é uma linha só.
 */
function separarLinhas(leituras: Leitura[]): LinhaLida[] {
  const linhas = leituras.map((l) => {
    const grupos: CompassoLido[][] = [];
    l.compassos.forEach((c, k) => {
      if (k === 0 || c.sistema !== l.compassos[k - 1]!.sistema) grupos.push([]);
      grupos.at(-1)!.push(c);
    });
    return grupos;
  });
  const modelo = leituras.findIndex((l) => l.porLinhas);
  if (modelo < 0) return [leituras.map((l) => l.compassos)];
  const temNotas = (linha: CompassoLido[] | undefined) =>
    linha?.some((c) => c.eventos.some((e) => e.altura)) ?? false;
  const notas = (linha: CompassoLido[]) => linha.flatMap((c) => assinatura(c.eventos));
  const guia = linhas[modelo]!.map((_, i) => linhas.filter((_, n) => leituras[n]!.porLinhas)
    .map((l) => notas(l[i] ?? [])).reduce((a, b) => (b.length > a.length ? b : a)));
  const lugares = linhas.map((l, n) =>
    (leituras[n]!.porLinhas ? guia.map((_, i) => i) : alinhar(guia, l.map(notas))));
  return guia.map((_, i) => {
    const daLinha = linhas.map((l, n) => {
      const linha = l[lugares[n]![i]!];
      return linha && !linha.some((c) => c.perdido) ? linha : null;
    });
    // Uma linha inteira de pausas, onde outra leitura viu notas, é falha de leitura.
    return daLinha.some((l) => l && temNotas(l)) ? daLinha.map((l) => (l && temNotas(l) ? l : null)) : daLinha;
  });
}

/** Passa as notas sem acidente próprio de uma armadura para outra. */
function rearmar(c: CompassoLido, quintas: number): void {
  for (const e of c.eventos)
    if (e.altura && e.altura.alteracao === alteracaoDaArmadura(e.altura.letra, c.armadura))
      e.altura = { ...e.altura, alteracao: alteracaoDaArmadura(e.altura.letra, quintas) };
  c.armadura = quintas;
}

/**
 * Decide a armadura de cada linha por votação e reescreve as notas nela. A armadura se
 * repete em toda linha: uma diferente, que a linha seguinte não confirma, é erro.
 */
function acertarArmaduras(linhas: LinhaLida[]): void {
  const votar = (linha: LinhaLida) => {
    const votos = new Map<number, number>();
    for (const l of linha) {
      const c = l?.[0];
      // Com a clave errada, os sinais ao lado dela também se perdem.
      if (!c || c.desvio || c.quintas === null) continue;
      votos.set(c.quintas, (votos.get(c.quintas) ?? 0) + 3);
    }
    return [...votos].reduce<[number, number] | null>((a, b) => (a && a[1] >= b[1] ? a : b), null);
  };
  const inicios = linhas.map(votar);
  let atual = inicios[0]?.[0] ?? 0;
  linhas.forEach((linha, i) => {
    const lida = inicios[i];
    // Linha seguinte sem armadura lida: nada indica mudança.
    const seguinte = inicios[i + 1] ?? (i + 1 < linhas.length ? [atual, 1] as const : undefined);
    if (lida && lida[0] !== atual && (seguinte ? seguinte[0] === lida[0] : lida[1] > 3)) atual = lida[0];
    const avisar = (mensagem: string) => linha.forEach((l) => l?.[0]?.mensagens.push(mensagem));
    if (!lida && atual !== 0)
      avisar("A armadura desta linha não foi lida. Usei a da linha anterior; confira.");
    if (lida && lida[1] > 3 && lida[0] !== atual)
      avisar("A armadura desta linha foi lida diferente da linha anterior e da seguinte. Mantive a anterior; confira.");
    // Mudança no meio da linha: vale se duas leituras a viram ou se a linha seguinte a confirma.
    const mudancas = linha.flatMap((l) => {
      const k = l?.findIndex((c, q) => q > 0 && c.quintas !== null && !c.desvio) ?? -1;
      return k < 0 ? [] : [{ k, quintas: l![k]!.quintas! }];
    });
    const comum = maisComum(mudancas, (m) => `${m.k}/${m.quintas}`);
    const confirmada = comum && comum.quintas !== atual && (seguinte?.[0] === comum.quintas
      || mudancas.filter((m) => m.quintas === comum.quintas).length > 1);
    // A linha seguinte já começa em outra armadura: a mudança está nesta, mesmo mal lida.
    const proxima = seguinte && seguinte[1] > 3 && seguinte[0] !== (confirmada ? comum.quintas : atual)
      && (inicios[i + 2]?.[0] ?? seguinte[0]) === seguinte[0] ? seguinte[0] : null;
    const mudanca = confirmada ? comum : comum && proxima !== null ? { k: comum.k, quintas: proxima } : null;
    if (proxima !== null)
      for (const l of linha)
        l?.slice(1).forEach((c) => c.mensagens.push(
          "A armadura muda nesta linha, mas o sinal não foi bem lido. Confira os sustenidos e bemóis."));
    for (const l of linha)
      l?.forEach((c, k) => {
        rearmar(c, mudanca && k >= mudanca.k ? mudanca.quintas : atual);
        c.quintas = k === 0 ? atual : k === mudanca?.k ? mudanca.quintas : null;
      });
    if (mudanca) atual = mudanca.quintas;
  });
}

interface Evidencia { ticks: number; sozinha: boolean }

/** 0 quando a soma combina com a fórmula; metade quando falta só o ponto da única nota. */
const discordancia = (e: Evidencia, duracao: number) =>
  (e.ticks === duracao ? 0 : e.sozinha && e.ticks * 3 === duracao * 2 ? 0.5 : 1);

/** Compassos de custo que uma mudança de fórmula precisa economizar para ser aceita. */
const CUSTO_MUDANCA = 2.5;
/** Começar em uma fórmula diferente da deduzida para a página toda. */
const CUSTO_COMECO = 1;

/**
 * Fórmula de cada compasso, em cada leitura. O sinal de uma mudança costuma se perder na
 * foto, mas as durações mostram onde ela acontece: vários compassos seguidos passam a
 * somar outro valor, em mais de uma leitura.
 */
function decidirFormulas(linhas: LinhaLida[], inicial: Formula, escolhida: boolean): Formula[][][] {
  const chaves = (l: CompassoLido[]) => l.map((c) => assinatura(c.eventos));
  const colunas: { linha: number; somas: Evidencia[] }[] = [];
  const mapas = linhas.map((linha, i) => {
    const presentes = linha.filter((l) => l !== null);
    const tamanho = maisComum(presentes, (l) => l.length)?.length ?? 0;
    const guia = presentes.find((l) => l.length === tamanho);
    if (!guia) return null;
    const inicio = colunas.length;
    const pares = linha.map((l) => (l ? alinhar(chaves(guia), chaves(l)) : []));
    guia.forEach((_, k) => colunas.push({
      linha: i,
      somas: linha.flatMap((l, n) => {
        const c = l?.[pares[n]![k]!];
        return c && !c.vazio && !c.duvidoso
          ? [{ ticks: soma(c.eventos), sozinha: c.eventos.length === 1 }] : [];
      }),
    }));
    return { inicio, pares };
  });

  const frequentes = new Map<number, number>();
  for (const { somas } of colunas) {
    const comum = maisComum(somas, (s) => s.ticks)?.ticks;
    if (comum) frequentes.set(comum, (frequentes.get(comum) ?? 0) + 1);
  }
  const estados = [inicial, ...[...frequentes]
    .filter(([ticks, n]) => n >= 3 && ticks !== duracaoDe(inicial))
    .map(([ticks]) => deduzirFormula(ticks, linhas.flatMap((l) => l.flatMap((x) => x ?? []))
      .map((c) => c.eventos).filter((e) => soma(e) === ticks)))
    .filter((f, k, todas) => todas.findIndex((g) => duracaoDe(g) === duracaoDe(f)) === k)];
  // Caminho mais barato: discordar das durações custa; mudar de fórmula custa mais.
  let custos: number[] = estados.map((_, e) => (e ? (escolhida ? Infinity : CUSTO_COMECO) : 0));
  const voltas = colunas.map(({ somas }, c) => {
    const melhor = custos.indexOf(Math.min(...custos));
    const origem = estados.map((_, e) => (c > 0 && custos[melhor]! + CUSTO_MUDANCA < custos[e]! ? melhor : e));
    custos = estados.map((f, e) => custos[origem[e]!]! + (origem[e] === e ? 0 : CUSTO_MUDANCA)
      + somas.reduce((s, x) => s + discordancia(x, duracaoDe(f)), 0) / Math.max(1, somas.length));
    return origem;
  });
  const caminho = new Array<Formula>(colunas.length);
  let e = custos.indexOf(Math.min(...custos));
  for (let c = colunas.length - 1; c >= 0; c--) {
    caminho[c] = estados[e]!;
    e = voltas[c]![e]!;
  }
  let anterior = inicial;
  return linhas.map((linha, i) => {
    const mapa = mapas[i];
    const formulas = linha.map((l, n) => {
      let atual = mapa ? caminho[mapa.inicio]! : anterior;
      return (l ?? []).map((_, k) => {
        const coluna = mapa?.pares[n]!.indexOf(k) ?? -1;
        if (coluna >= 0) atual = caminho[mapa!.inicio + coluna]!;
        return atual;
      });
    });
    const ultima = colunas.reduce((u, c, k) => (c.linha === i ? k : u), -1);
    if (ultima >= 0) anterior = caminho[ultima]!;
    return formulas;
  });
}

// --- Compassos que não fecham -------------------------------------------------

interface CompassoPronto {
  eventos: Evento[];
  duracao: number;
  formula: Formula;
  /** 2 = fechou como lido; 1 = fechou com conserto; 0 = não fechou. */
  confianca: 0 | 1 | 2;
  mensagens: string[];
  /** O que muda a partir deste compasso; nulo quando nada foi escrito. */
  quintas: number | null;
  modo: Modo | null;
  andamentos: Andamento[];
  faixa: Faixa | null;
  /** Linha da página e posição nela, preenchidas ao montar a página. */
  lugar?: Omit<Lugar, "pagina">;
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

/**
 * Um compasso de cada fórmula, juntos por falta da barra entre eles. O sinal da nova
 * fórmula pode ter sido lido como uma nota, bem na divisão.
 */
function dividirNaMudanca(eventos: Evento[], antes: number, depois: number) {
  const tentar = (lista: Evento[]) => {
    let t = 0;
    const corte = lista.findIndex((e) => (t += e.duracao) === antes) + 1;
    return corte && soma(lista) === antes + depois ? [lista.slice(0, corte), lista.slice(corte)] : null;
  };
  const direto = tentar(eventos);
  if (direto) return { partes: direto, retirado: null };
  let t = 0;
  const falso = eventos.findIndex((e) => (t += e.duracao) > antes);
  const partes = falso > 0 ? tentar(eventos.filter((_, k) => k !== falso)) : null;
  return partes && { partes, retirado: eventos[falso]! };
}

/**
 * Falta exatamente um ponto de aumento. Só o propõe onde a escrita o pede: na nota que
 * está sozinha no compasso ou antes de uma figura que vale o ponto (♩. ♪).
 */
function reporPonto(eventos: Evento[], falta: number, pulso: number) {
  const opcoes = new Map<string, { eventos: Evento[]; alvo: Evento; custo: number }>();
  eventos.forEach((alvo, k) => {
    if (eventos.length > 1 && eventos[k + 1]?.duracao !== falta) return;
    if (alvo.pontos || alvo.duracao !== 2 * falta || alvo.quialtera[0] !== alvo.quialtera[1]) return;
    const novos = eventos.map((e, q) => (q === k ? { ...e, pontos: 1, duracao: e.duracao + falta } : e));
    opcoes.set(assinatura(novos).join(), { eventos: novos, alvo, custo: atravessam([novos], pulso) });
  });
  const [melhor, segunda] = [...opcoes.values()].sort((a, b) => a.custo - b.custo);
  return melhor && (!segunda || segunda.custo > melhor.custo) ? melhor : null;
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

/** Distribui o que não coube, sem perder notas. Uma quiáltera nunca é cortada ao meio. */
function repartir(eventos: Evento[], duracao: number): Evento[][] {
  const partes: Evento[][] = [[]];
  for (const grupo of agrupar(eventos)) {
    if (grupo.length > 1 && soma(grupo) <= duracao) {
      if (soma(partes.at(-1)!) + soma(grupo) > duracao) partes.push([]);
      partes.at(-1)!.push(...grupo);
      continue;
    }
    // Só uma quiáltera mal lida passa de um compasso: vale o tempo dela, em pausa.
    const e = grupo.length > 1 ? { ...criarPausa(0, "semibreve"), duracao: soma(grupo) } : grupo[0]!;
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

/** Compassos separados aqui dividem por igual o espaço do que foi lido. */
const repartirFaixa = (f: Faixa | null, i: number, n: number): Faixa | null =>
  f && [f[0] + ((f[1] - f[0]) * i) / n, f[0] + ((f[1] - f[0]) * (i + 1)) / n];

/** Tira a pausa de compasso inteiro que o reconhecimento acrescenta a um compasso já cheio. */
function semPausaExtra(eventos: Evento[], duracao: number): Evento[] {
  const fim = eventos.at(-1);
  return eventos.length > 1 && fim && !fim.altura && fim.figura === "semibreve"
    && soma(eventos) - fim.duracao >= duracao ? eventos.slice(0, -1) : eventos;
}

const MENSAGEM_COMBINADA =
  "Nenhuma leitura sozinha completou este compasso. Juntei as durações de várias; confira.";

/**
 * Quando nenhuma leitura fecha o compasso, mas todas viram as mesmas figuras em ordem,
 * escolhe para cada uma a duração mais votada entre as lidas, desde que a soma feche.
 * Nulo se nada fechar ou se houver empate.
 */
function combinar(leituras: Evento[][], duracao: number): Evento[] | null {
  const tamanho = maisComum(leituras, (l) => l.length)?.length ?? 0;
  const iguais = leituras.filter((l) => l.length === tamanho);
  if (tamanho < 2 || iguais.length < 2) return null;
  const som = (e: Evento) => (e.altura ? midi(e.altura) : "p");
  interface Caminho { votos: number; empate: boolean; eventos: Evento[] }
  let caminhos = new Map<number, Caminho>([[0, { votos: 0, empate: false, eventos: [] }]]);
  for (let k = 0; k < tamanho; k++) {
    const lidos = iguais.map((l) => l[k]!);
    const modelo = maisComum(lidos, som)!;
    const opcoes = new Map<number, { votos: number; evento: Evento }>();
    for (const e of lidos) {
      const o = opcoes.get(e.duracao)
        ?? { votos: 0, evento: { ...e, tipo: modelo.tipo, altura: modelo.altura, ligada: modelo.ligada } };
      o.votos++;
      opcoes.set(e.duracao, o);
    }
    const novos = new Map<number, Caminho>();
    for (const [t, c] of caminhos)
      for (const [d, o] of opcoes) {
        if (t + d > duracao) continue;
        const votos = c.votos + o.votos;
        const atual = novos.get(t + d);
        if (atual && atual.votos > votos) continue;
        novos.set(t + d, {
          votos, empate: c.empate || atual?.votos === votos, eventos: [...c.eventos, o.evento],
        });
      }
    caminhos = novos;
  }
  const melhor = caminhos.get(duracao);
  if (melhor && !melhor.empate) return melhor.eventos;
  // Sem os traços de união, colcheias e semicolcheias parecem semínimas. As que alguma
  // leitura viu mais curtas dividem por igual o tempo que as outras deixam.
  const votadas = iguais[0]!.map((_, k) => maisComum(iguais.map((l) => l[k]!), (e) => `${som(e)}/${e.duracao}`)!);
  const curta = votadas.map((e, k) => iguais.some((l) => l[k]!.duracao < e.duracao));
  const resto = duracao - soma(votadas.filter((_, k) => !curta[k]));
  const cada = resto / curta.filter(Boolean).length;
  const figura = FIGURAS.find((f) => ticksDaFigura(f) === cada);
  if (!figura) return null;
  return votadas.map((e, k) => (curta[k] ? { ...e, figura, pontos: 0, duracao: cada, quialtera: [1, 1] } : e));
}

/** Aplica `combinar` aos compassos de uma linha que nenhuma leitura conseguiu fechar. */
function combinarLinha(linha: LinhaLida, formulas: Formula[][]): LinhaLida {
  const limpas = linha.map((l, n) => l?.map((c, k) => (c.vazio ? c
    : { ...c, eventos: semPausaExtra(c.eventos, duracaoDe(formulas[n]![k]!)) })) ?? null);
  const tamanho = maisComum(limpas.filter((l) => l !== null), (l) => l.length)?.length ?? 0;
  const iguais = limpas.flatMap((l, n) => (l?.length === tamanho ? [{ l, fs: formulas[n]! }] : []));
  if (iguais.length < 2) return limpas;
  for (let k = 0; k < tamanho; k++) {
    const duracao = duracaoDe(iguais[0]!.fs[k]!);
    const lidos = iguais.map(({ l }) => l[k]!);
    if (lidos.some((c) => c.vazio || soma(c.eventos) === duracao)) continue;
    const eventos = combinar(lidos.map((c) => c.eventos), duracao);
    if (!eventos) continue;
    for (const { l } of iguais)
      l[k] = { ...l[k]!, eventos, duvidoso: true, mensagens: [...l[k]!.mensagens, MENSAGEM_COMBINADA] };
  }
  return limpas;
}

interface Posicao {
  primeiro: boolean;
  ultimo: boolean;
  /** Fórmulas dos compassos ao lado. */
  anterior: Formula;
  seguinte: Formula;
  anacruse: number;
}

function ajustar(lido: CompassoLido, formula: Formula, foto: boolean, pos: Posicao): CompassoPronto[] {
  const duracao = duracaoDe(formula);
  const medida = { ...formula, duracao };
  const montar = (
    partes: Evento[][], confianca: 0 | 1 | 2, aviso?: string, tamanho = duracao,
  ): CompassoPronto[] => partes.map((eventos, i) => ({
    eventos, duracao: tamanho, formula,
    confianca: lido.duvidoso ? Math.min(1, confianca) as 0 | 1 : confianca,
    quintas: i === 0 ? lido.quintas : null, modo: i === 0 ? lido.modo : null,
    andamentos: i === 0 ? lido.andamentos : [],
    faixa: repartirFaixa(lido.faixa, i, partes.length),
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
    if (pos.primeiro && !pos.ultimo)
      return montar([eventos], foto ? 1 : 2,
        foto ? "Compasso inicial incompleto. Tratei como anacruse; confira se não falta nota." : undefined, ticks);
    if (!foto || (pos.ultimo && pos.anacruse > 0 && ticks + pos.anacruse === duracao))
      return montar([eventos], 2, undefined, ticks);
    const ponto = reporPonto(eventos, duracao - ticks, pulsoDoCompasso(formula.tempos, formula.unidade));
    if (ponto)
      return montar([ponto.eventos], 1,
        `Faltava um ponto de aumento. Coloquei na ${nomeDe(ponto.alvo)}; confira.`);
    return montar([completar(eventos)], 0, "As durações não completam o compasso. Preenchi o final com pausa.");
  }
  if (foto) {
    const antes = duracaoDe(pos.anterior) !== duracao ? pos.anterior : formula;
    const depois = antes === formula ? pos.seguinte : formula;
    if (duracaoDe(antes) !== duracaoDe(depois)) {
      const mudanca = dividirNaMudanca(eventos, duracaoDe(antes), duracaoDe(depois));
      if (mudanca) {
        const sobra = mudanca.retirado ? ` e retirei uma ${nomeDe(mudanca.retirado)} que sobrava` : "";
        const aviso = `Uma barra não foi reconhecida na mudança de compasso. Dividi${sobra}.`;
        const partes = montar(mudanca.partes, 1, aviso);
        // A armadura nova, escrita junto da fórmula, só vale depois da barra.
        return partes.map((p, i) => ({
          ...p, formula: i ? depois : antes, duracao: duracaoDe(i ? depois : antes),
          quintas: i ? lido.quintas : null,
        }));
      }
    }
    const exatas = dividir(eventos, duracao);
    if (exatas) return montar(exatas, 1, "Uma barra de compasso não foi reconhecida. Dividi pela duração.");
    const sobra = retirarSobra(eventos, duracao);
    if (sobra) {
      const divisao = sobra.partes.length > 1 ? " e dividi numa barra não reconhecida" : "";
      return montar(sobra.partes, 1,
        `Sobrava uma ${nomeDe(sobra.retirado)}. Retirei essa figura${divisao}.`);
    }
    // Uma figura grande demais no lugar de outra: mantém o compasso e marca o lugar.
    const maior = eventos.reduce((a, b) => (b.duracao > a.duracao ? b : a));
    const vago = duracao - (ticks - maior.duracao);
    const pausas = vago > 0 && maior.duracao >= 4 * vago ? decompor(vago, null, false) : null;
    if (pausas)
      return montar([eventos.flatMap((e) => (e === maior ? pausas : [e]))], 0,
        `Uma ${nomeDe(maior)} não cabe neste compasso. Coloquei pausa no lugar; confira a nota no original.`);
  }
  return montar(repartir(eventos, duracao).map(completar), 0,
    "As durações passam do compasso. Separei o excesso em outro compasso.");
}

/** Fórmulas como estão escritas num MusicXML. */
function formulasEscritas(compassos: CompassoLido[], inicial: Formula): Formula[] {
  let atual = inicial;
  return compassos.map((c, k) => (atual = (k > 0 && c.formula) || atual));
}

/** Uma linha que nenhuma leitura conseguiu ler: um compasso vazio marca o lugar. */
function linhaPerdida(formula: Formula): CompassoPronto {
  const duracao = duracaoDe(formula);
  return {
    eventos: preencherComPausas(0, duracao, { ...formula, duracao }), duracao, formula, confianca: 0,
    quintas: null, modo: null, andamentos: [], faixa: null,
    mensagens: ["Uma linha inteira da partitura não pôde ser lida e falta aqui. Complete pelo original."],
  };
}

/** Lugar de cada compasso na linha; por igual quando as leituras não o informam. */
function situar(compassos: CompassoPronto[], linha: number): void {
  const n = compassos.length;
  const medidas = compassos.every((c, k) =>
    c.faixa && (k === 0 || c.faixa[0] >= compassos[k - 1]!.faixa![0]));
  compassos.forEach((c, k) => {
    const [inicio, fim] = medidas ? c.faixa! : [k / n, (k + 1) / n];
    c.lugar = { linha, inicio, fim };
  });
}

function montarPagina(
  leituras: Leitura[], inicial: Formula, foto: boolean, escolhida: boolean,
): CompassoPronto[] {
  const linhas = separarLinhas(leituras);
  if (leituras.some((l) => l.porLinhas)) acertarArmaduras(linhas);
  const formulas = foto ? decidirFormulas(linhas, inicial, escolhida)
    : [[formulasEscritas(leituras[0]!.compassos, inicial)]];
  let corrente = inicial;
  return linhas.flatMap((original, i) => {
    const linha = foto && linhas.length > 1 ? combinarLinha(original, formulas[i]!) : original;
    const prontas = linha.flatMap((l, n) => {
      if (!l) return [];
      const fs = formulas[i]![n]!;
      const primeira = i === 0 ? soma(l[0]!.eventos) : 0;
      const anacruse = linhas.length === 1 && primeira < duracaoDe(inicial) ? primeira : 0;
      return [l.flatMap((c, k) => ajustar(c, fs[k]!, foto, {
        primeiro: i === 0 && k === 0, ultimo: i === linhas.length - 1 && k === l.length - 1,
        anterior: fs[k - 1] ?? corrente,
        seguinte: fs[k + 1] ?? formulas[i + 1]?.find((f) => f.length)?.[0] ?? fs[k]!,
        anacruse,
      }))];
    });
    const compassos = prontas.length ? comparar(prontas, leituras.length) : [linhaPerdida(corrente)];
    corrente = compassos.at(-1)!.formula;
    if (leituras.some((l) => l.porLinhas))
      situar(compassos, i);
    return compassos;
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

/** Peso de uma leitura, pela confiança: uma limpa vale mais que duas consertadas. */
const PESO = [1, 2, 5] as const;

/** Leituras iguais que bastam, mesmo que outra discorde. */
const MAIORIA = 3;

/** Acima do Sol5 ou abaixo do Ré4, em linhas suplementares. */
const foraDaPauta = (e: Evento) => e.altura !== null && (grau(e.altura) > 39 || grau(e.altura) < 29);

/** Junta as leituras, compasso a compasso, e marca onde elas não concordam. */
function comparar(leituras: CompassoPronto[][], total: number): CompassoPronto[] {
  const tamanho = maisComum(leituras, (l) => l.length)!.length;
  const nota = (l: CompassoPronto[]) =>
    l.reduce((s, c) => s + PESO[c.confianca], 0) / l.length + (l.length === tamanho ? 0.5 : 0);
  const base = leituras.reduce((m, l, k) => (nota(l) > nota(leituras[m]!) ? k : m), 0);
  const assinaturas = leituras.map((l) => l.map((c) => assinatura(c.eventos)));
  const outras = leituras.flatMap((l, k) =>
    k === base ? [] : [{ l, pares: alinhar(assinaturas[base]!, assinaturas[k]!) }]);

  return leituras[base]!.map((atual, i) => {
    const versoes = [atual, ...outras.flatMap(({ l, pares }) => l[pares[i]!] ?? [])]
      .filter((v) => v === atual || v.duracao === atual.duracao);
    const grupos = new Map<string, { peso: number; votos: number; versao: CompassoPronto }>();
    for (const v of versoes) {
      const chave = assinatura(v.eventos).join();
      const g = grupos.get(chave) ?? { peso: 0, votos: 0, versao: v };
      g.peso += PESO[v.confianca];
      g.votos++;
      if (v.confianca > g.versao.confianca) g.versao = v;
      grupos.set(chave, g);
    }
    const melhor = [...grupos.values()].reduce((a, b) => (b.peso > a.peso ? b : a));
    const seguro = melhor.votos > 1 && melhor.versao.confianca === 2
      && (melhor.votos >= MAIORIA
        || [...grupos.values()].every((g) => g === melhor || g.versao.confianca < 2));
    const mensagens = [...melhor.versao.mensagens];
    const ritmo = (c: CompassoPronto) => c.eventos.map((e) => `${e.altura ? "" : "p"}${e.duracao}`).join();
    // Fora da pauta, uma linha suplementar a mais ou a menos muda a nota sem estragar a conta.
    const outraAltura = [...grupos.values()].some((g) => g !== melhor && g.versao.confianca === 2
      && ritmo(g.versao) === ritmo(melhor.versao)
      && g.versao.eventos.some((e, k) => foraDaPauta(e) && e.altura && melhor.versao.eventos[k]!.altura
        && grau(e.altura) !== grau(melhor.versao.eventos[k]!.altura!)));
    if (seguro && outraAltura)
      mensagens.push("Uma das leituras viu outra altura neste compasso. Confira as notas.");
    if (!seguro && (grupos.size > 1 || versoes.length < total))
      mensagens.push("As leituras da imagem não concordam neste compasso.");
    else if (melhor.versao.confianca < 2 && !mensagens.length)
      mensagens.push("Este compasso foi lido com dúvida. Confira as notas.");
    return {
      ...melhor.versao, faixa: atual.faixa ?? versoes.find((v) => v.faixa)?.faixa ?? null, mensagens, formula: atual.formula, quintas: atual.quintas, modo: atual.modo,
      andamentos: [atual, ...versoes].find((v) => v.andamentos.length)?.andamentos ?? [],
    };
  });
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
  const lugares: (Lugar | null)[] = [];
  const andamentos: Andamento[] = [];
  let formula = formulaEscolhida;
  let quintas = 0;
  let modo: Modo | null = null;
  let titulo: string | null = null;
  let compositor: string | null = null;
  let tick = 0;

  for (const [numeroDaPagina, pagina] of paginas.entries()) {
    const gerais: string[] = [];
    if (!pagina.leituras.length) {
      avisos.push({ compasso: null, mensagem: `"${pagina.nome}" não pôde ser lida e ficou de fora.` });
      continue;
    }
    const leituras = pagina.leituras.map((x) => lerMusicXml(x, pagina.foto));
    const inicial = formulaEscolhida ?? decidirFormula(leituras, pagina.foto, formula, gerais);
    const prontos = montarPagina(leituras, inicial, pagina.foto, formulaEscolhida !== null);
    // Um sinal visto por uma leitura só costuma ser engano dela.
    const ditas = leituras.flatMap((l) => l.gerais);
    gerais.push(...new Set(ditas.filter((g) =>
      leituras.length === 1 || ditas.filter((x) => x === g).length > 1)));

    // A leitura por linhas não traz título.
    const titulos = leituras.filter((l) => !l.porLinhas).map((l) => l.titulo);
    if (titulo === null) {
      titulo = melhorTexto(titulos);
      if (titulo && new Set(titulos).size > 1)
        gerais.push("O título teve leituras diferentes. Confira se está certo.");
    }
    compositor ??= melhorTexto(leituras.map((l) => l.compositor));

    const armadura = maisComum(leituras.flatMap((l) => l.compassos[0]!.quintas ?? []), (q) => q);
    prontos.forEach((c, i) => {
      const nova = i === 0 ? armadura ?? c.quintas : c.quintas;
      if (nova !== null) quintas = nova;
      modo = c.modo ?? modo;
      for (const a of c.andamentos) {
        const quando = tick + Math.min(a.tick, c.duracao - 1);
        if (quando > (andamentos.at(-1)?.tick ?? -1))
          andamentos.push({ ...a, tick: quando, bpm: Math.max(20, Math.min(300, Math.round(a.bpm))) });
      }
      const anterior = i > 0 ? prontos[i - 1]!.formula : c.formula;
      if (pagina.foto && duracaoDe(anterior) !== duracaoDe(c.formula))
        c.mensagens.push(`O compasso muda para ${c.formula.tempos}/${c.formula.unidade} aqui, pela soma das durações. Confira.`);
      let inicio = 0;
      const eventos = c.eventos.map((e): Evento => {
        const novo = { ...e, inicio };
        inicio += e.duracao;
        return novo;
      });
      avisos.push(...c.mensagens.map((mensagem) => ({ compasso: compassos.length, mensagem })));
      lugares.push(c.lugar ? { pagina: numeroDaPagina, ...c.lugar } : null);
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
  return { conteudo: { titulo, compositor, andamentos, compassos: conferidos }, lugares, avisos };
}
