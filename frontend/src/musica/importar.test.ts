import { expect, test } from "vitest";
import { midi } from "./alturas";
import porLinha from "./amostras/leituras-por-linha.json";
import amostras from "./amostras/leituras-reais.json";
import { criarConteudo } from "./edicao";
import { importar } from "./importar";
import { gerarMusicXml } from "./musicxml";
import type { Compasso, Conteudo } from "./tipos";

const escrever = (compassos: Compasso[]) => compassos.flatMap((c) =>
  c.eventos.map((e) => `${e.altura ? midi(e.altura) : "p"}:${e.duracao}`)).join(" ");
const notas = (c: Conteudo) => c.compassos.map((m) =>
  m.eventos.map((e) => (e.altura ? `${e.altura.letra}${e.altura.oitava}` : "p") + ":" + e.duracao / 10080).join(" "));

const DURACAO: Record<string, number> = { whole: 16, half: 8, quarter: 4, eighth: 2, "16th": 1 };
/** "C5 quarter" ou "p half"; ponto como sufixo: "C5 quarter." */
function nota(texto: string, extra = ""): string {
  const [altura, tipo] = texto.split(" ") as [string, string];
  const figura = tipo.replace(".", "");
  const ponto = tipo.endsWith(".");
  const som = altura === "p" ? "<rest/>"
    : `<pitch><step>${altura[0]}</step><octave>${altura[1]}</octave></pitch>`;
  return `<note>${som}<duration>${DURACAO[figura]! * (ponto ? 1.5 : 1)}</duration>${extra}`
    + `<voice>1</voice><type>${figura}</type>${ponto ? "<dot/>" : ""}</note>`;
}
const QUATRO = "<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>";
const SEM_FORMULA = "<attributes><divisions>4</divisions></attributes>";
const xml = (...compassos: string[]) => `<score-partwise><part id="P1">${compassos
  .map((c) => `<measure>${c}</measure>`).join("")}</part></score-partwise>`;
const linha = (s: string) => s.split(", ").map((n) => nota(n)).join("");
const foto = (...leituras: string[]) => importar([{ nome: "f", foto: true, leituras }], "Foto");
const doCompasso = (r: ReturnType<typeof importar>, c: number) =>
  r.avisos.filter((a) => a.compasso === c).map((a) => a.mensagem);
const CHEIO = linha("C5 quarter, D5 quarter, E5 quarter, F5 quarter");

test.each(Object.entries(amostras))("imagem real do usuário: %s", (nome, a) => {
  const { conteudo } = importar([{ nome, foto: true, leituras: a.leituras }], nome);
  expect(escrever(conteudo.compassos)).toBe(a.esperado);
});

test("imagens reais: dados preenchidos e dúvidas apontadas", () => {
  const ler = (nome: keyof typeof amostras) =>
    importar([{ nome, foto: true, leituras: amostras[nome].leituras }], nome);
  const holy = ler("holy");
  expect(holy.conteudo).toMatchObject({ titulo: "O Holy Night", compassos: { length: 26 } });
  expect(holy.conteudo.compassos[0]).toMatchObject({ tempos: 12, unidade: 8, quintas: 0, modo: "maior" });
  expect(holy.avisos.some((a) => a.mensagem.includes("usei 12/8"))).toBe(true);
  const ligados = holy.conteudo.compassos.flatMap((c, i) => (c.eventos.some((e) => e.ligada) ? [i + 1] : []));
  expect(ligados).toEqual([2, 7, 15, 16, 17, 19, 20, 21, 22, 23, 24]);
  expect(doCompasso(holy, 3).join()).toMatch(/mínima.*Retirei/);
  expect(ler("jingle").conteudo).toMatchObject({ titulo: "Jingle Bells", compositor: "James Lord Pierpont" });
  // Quando as três leituras concordam, nenhum compasso fica marcado.
  expect(ler("brilha").avisos.filter((a) => a.compasso !== null)).toEqual([]);
});

test("MusicXML gerado aqui volta igual", () => {
  const c = criarConteudo({
    titulo: "Teste & cia", compositor: null, tempos: 6, unidade: 8, quintas: -1, modo: "menor", bpm: 60, quantidade: 3,
  });
  const base = { pontos: 0, digitacao: null, tipo: "nota" as const, altura: { letra: "B" as const, alteracao: -1, oitava: 4 } };
  c.compassos[0]!.eventos = [
    { ...base, inicio: 0, duracao: 3360, figura: "colcheia", quialtera: [3, 2], ligada: false },
    { ...base, inicio: 3360, duracao: 3360, figura: "colcheia", quialtera: [3, 2], ligada: false },
    { ...base, inicio: 6720, duracao: 3360, figura: "colcheia", quialtera: [3, 2], ligada: false },
    { ...base, inicio: 10080, duracao: 20160, figura: "minima", quialtera: [1, 1], ligada: true },
  ];
  c.compassos[1]!.eventos = [
    { ...base, inicio: 0, duracao: 30240, figura: "minima", pontos: 1, quialtera: [1, 1], ligada: false },
  ];
  const r = importar([{ nome: "x", foto: false, leituras: [gerarMusicXml(c)] }], "x");
  expect(r.conteudo).toEqual(c);
  expect(r.avisos).toEqual([]);
});

test("arquivo sem fórmula, título ou andamento diz o que assumiu", () => {
  const r = foto(xml(SEM_FORMULA + linha("C5 quarter, C5 quarter, C5 quarter"), linha("E5 half, E5 quarter")));
  expect(r.conteudo).toMatchObject({ titulo: "Foto", andamentos: [{ tick: 0, bpm: 72, pulso: 10080 }] });
  expect(r.conteudo.compassos[0]).toMatchObject({ tempos: 3, unidade: 4 });
  expect(r.avisos.filter((a) => a.compasso === null)).toHaveLength(3);
});

test("compasso incompleto é completado com pausa e avisado", () => {
  const r = foto(xml(QUATRO + CHEIO, linha("C5 quarter, D5 half"), CHEIO));
  expect(notas(r.conteudo)[1]).toBe("C5:1 D5:2 p:1");
  expect(doCompasso(r, 1).join()).toContain("não completam");
});

test("excesso sem solução única não perde notas", () => {
  const r = foto(xml(QUATRO + CHEIO, linha("C5 quarter, D5 quarter, E5 half, F5 quarter"), CHEIO));
  expect(notas(r.conteudo).slice(1, 3)).toEqual(["C5:1 D5:1 E5:2", "F5:1 p:1 p:2"]);
  expect(doCompasso(r, 1).join()).toContain("passam do compasso");
});

test("barra perdida é recuperada", () => {
  const r = foto(xml(QUATRO + CHEIO, CHEIO + CHEIO));
  expect(r.conteudo.compassos).toHaveLength(3);
  expect(doCompasso(r, 1).join()).toContain("barra");
});

test("a maioria das leituras decide, e a divergência fica marcada", () => {
  const outro = linha("C5 quarter, D5 quarter, E5 quarter, G5 quarter");
  const r = foto(xml(QUATRO + CHEIO, outro), xml(QUATRO + CHEIO, CHEIO), xml(QUATRO + CHEIO, CHEIO));
  expect(notas(r.conteudo)[1]).toBe("C5:1 D5:1 E5:1 F5:1");
  expect(doCompasso(r, 0)).toEqual([]);
  expect(doCompasso(r, 1).join()).toContain("não concordam");
});

test("leitura única com muitas falhas mantém a fórmula escrita", () => {
  const r = foto(xml(QUATRO + linha("C5 quarter"), linha("C5 half"), linha("C5 quarter, C5 half")));
  expect(r.conteudo.compassos[0]).toMatchObject({ tempos: 4, unidade: 4 });
});

test("a fórmula escolhida pelo usuário vence", () => {
  const pagina = { nome: "f", foto: true, leituras: [xml(QUATRO + CHEIO)] };
  expect(importar([pagina], "f", { tempos: 2, unidade: 4 }).conteudo.compassos).toHaveLength(2);
});

test("anacruse e último compasso complementar não geram aviso no arquivo", () => {
  const r = importar([{ nome: "f", foto: false, leituras: [
    xml(QUATRO + linha("G4 quarter"), CHEIO, linha("C5 half."))] }], "f");
  expect(r.conteudo.compassos.map((c) => c.duracao / 10080)).toEqual([1, 4, 3]);
  expect(r.avisos.filter((a) => a.compasso !== null)).toEqual([]);
});

test("acorde, apojatura, segunda voz e repetição são avisados", () => {
  const acorde = nota("C5 whole") + nota("E5 whole").replace("<note>", "<note><chord/>");
  const segunda = "<backup><duration>16</duration></backup>" + nota("G4 half").replace("<voice>1", "<voice>2");
  const r = importar([{ nome: "f", foto: false, leituras: [xml(
    QUATRO + acorde, "<note><grace/><pitch><step>A</step><octave>4</octave></pitch></note>" + CHEIO,
    CHEIO + segunda + '<barline><repeat direction="backward"/></barline>')] }], "f");
  expect(notas(r.conteudo)).toEqual(["E5:4", "C5:1 D5:1 E5:1 F5:1", "C5:1 D5:1 E5:1 F5:1"]);
  expect(doCompasso(r, 0).join()).toContain("Acorde");
  expect(doCompasso(r, 1).join()).toContain("Apojatura");
  expect(doCompasso(r, 2).join()).toContain("mais de uma voz");
  expect(r.avisos.some((a) => a.compasso === null && a.mensagem.includes("repetição"))).toBe(true);
});

test("várias páginas continuam a mesma música; página perdida é avisada", () => {
  const armadura = QUATRO.replace("<time>", "<key><fifths>2</fifths></key><time>");
  const r = importar([
    { nome: "1", foto: true, leituras: [xml(armadura + CHEIO)] },
    { nome: "2", foto: true, leituras: [] },
    { nome: "3", foto: true, leituras: [xml(SEM_FORMULA + CHEIO)] },
  ], "Foto");
  expect(r.conteudo.compassos.map((c) => [c.tempos, c.quintas])).toEqual([[4, 2], [4, 2]]);
  expect(r.avisos.some((a) => a.mensagem.includes('"2" não pôde ser lida'))).toBe(true);
});

test("pausa de semibreve vale o compasso inteiro e o andamento é lido", () => {
  const tres = QUATRO.replace("<beats>4", "<beats>3");
  const metronomo = "<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>c. 90</per-minute></metronome></direction-type></direction>";
  const r = foto(xml(tres + metronomo + nota("p whole"), linha("C5 half."), linha("C5 half.")));
  expect(r.conteudo.compassos[0]!.duracao).toBe(30240);
  expect(r.conteudo.andamentos).toEqual([{ tick: 0, bpm: 90, pulso: 10080 }]);
  expect(r.avisos.filter((a) => a.compasso !== null)).toEqual([]);
});

test("quiáltera incompleta e ligadura sem par não quebram a partitura", () => {
  const terco = "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>";
  const tercina = nota("C5 eighth").replace("</note>", `${terco}</note>`);
  const r = foto(xml(QUATRO + tercina + linha("D5 quarter, E5 half"), nota("C5 half", '<tie type="start"/>') + nota("D5 half")));
  expect(notas(r.conteudo)[0]!.split(" ")).toHaveLength(5);
  expect(doCompasso(r, 0).join()).toContain("quiáltera");
  expect(doCompasso(r, 1).join()).toContain("ligadura");
});

test("arquivo danificado ou sem notas é recusado com mensagem", () => {
  expect(() => foto("<score-partwise><part>")).toThrow("danificado");
  expect(() => foto(xml(QUATRO + nota("p whole")))).toThrow("Nenhuma nota");
});
// --- Leitura linha por linha ---

/** Uma leitura por linhas: cada texto é uma linha da página; "|" separa os compassos. */
const porLinhas = (...linhas: (string | null)[]) => `<score-partwise por-linhas="yes"><part id="P1">${linhas
  .map((l) => (l === null ? '<measure linha-nao-lida="yes"><print new-system="yes"/></measure>'
    : l.split("|").map((c, k) => `<measure>${k ? "" : '<print new-system="yes"/>'}${c}</measure>`).join("")))
  .join("")}</part></score-partwise>`;
const linhaDe = (atributos: string, ...compassos: string[]) =>
  compassos.map((c, k) => (k ? "" : `<attributes><divisions>4</divisions>${atributos}</attributes>`) + c).join("|");
const armadura = (n: number) => `<key><fifths>${n}</fifths></key>`;
const DUAS = linha("C5 half, D5 half");

test.each(Object.entries(porLinha))("partitura lida linha por linha: %s", (_, a) => {
  const r = foto(...a.leituras);
  const lidos = r.conteudo.compassos.map((c) => escrever([c]));
  // Alinha pela maior sequência comum: um compasso a mais não desloca os seguintes.
  const tabela = [new Array<number>(lidos.length + 1).fill(0)];
  for (const g of a.gabarito) {
    const nova = [0];
    lidos.forEach((l, j) => nova.push(g === l ? tabela.at(-1)![j]! + 1
      : Math.max(tabela.at(-1)![j + 1]!, nova[j]!)));
    tabela.push(nova);
  }
  expect(tabela.at(-1)!.at(-1)).toBeGreaterThanOrEqual(a.minimo);
  const marcados = new Set(r.avisos.map((x) => x.compasso));
  const semAviso: number[] = [];
  for (let i = a.gabarito.length, j = lidos.length; j > 0;) {
    if (i && a.gabarito[i - 1] === lidos[j - 1] && tabela[i]![j] === tabela[i - 1]![j - 1]! + 1) { i--; j--; }
    else if (i && tabela[i - 1]![j]! >= tabela[i]![j - 1]!) i--;
    else if (!marcados.has(--j)) semAviso.push(j + 1);
  }
  expect(semAviso).toEqual([]);
});

test("durações de leituras diferentes se completam, sempre com aviso", () => {
  const ruim = (s: string) => porLinhas(linhaDe("", CHEIO, linha(s)), linhaDe("", CHEIO));
  // Nenhuma soma quatro tempos; a mais votada em cada figura soma.
  const r = foto(ruim("C5 half, D5 quarter, E5 half"), ruim("C5 quarter, D5 quarter, E5 half, "
    .slice(0, -2).replace("C5 quarter", "C5 half")), ruim("C5 half, D5 half, E5 quarter"));
  expect(notas(r.conteudo)[1]).toBe("C5:2 D5:1 E5:1");
  expect(doCompasso(r, 1).join()).toContain("Juntei as durações");
});

test("semicolcheias que perderam os traços dividem o tempo que sobra, com aviso", () => {
  const ruim = (s: string) => porLinhas(linhaDe("", CHEIO, linha(s)), linhaDe("", CHEIO));
  const semTraco = "E5 quarter, p quarter, B5 quarter, B5 quarter, E6 quarter, B5 quarter, C6 quarter";
  const r = foto(ruim(semTraco), ruim(semTraco),
    ruim("E5 quarter, p quarter, B5 quarter, B5 eighth, E6 eighth, B5 eighth, C6 eighth"));
  expect(notas(r.conteudo)[1]).toBe("E5:1 p:1 B5:1 B5:0.25 E6:0.25 B5:0.25 C6:0.25");
  expect(doCompasso(r, 1).join()).toContain("Juntei as durações");
});

test("nenhuma leitura ruim derruba a importação, e todo compasso fica completo", () => {
  let semente = 7;
  const sorte = (n: number) => (semente = (semente * 48271) % 2147483647) % n;
  const tres = "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>";
  const figuras = [["quarter", 12], ["eighth", 6], ["16th", 3], ["half", 24], ["whole", 48]] as const;
  const compasso = () => Array.from({ length: sorte(14) }, () => {
    const [tipo, d] = figuras[sorte(figuras.length)]!;
    const [ponto, terco] = [sorte(5) === 0, sorte(3) === 0];
    const som = sorte(5) ? `<pitch><step>${"CDEFGAB"[sorte(7)]}</step><octave>${4 + sorte(3)}</octave></pitch>` : "<rest/>";
    return `<note>${sorte(12) ? "" : "<chord/>"}${som}<duration>${Math.round(terco ? (d * 2) / 3 : ponto ? d * 1.5 : d)}</duration>`
      + `<voice>${sorte(9) ? 1 : 2}</voice><type>${tipo}</type>${!terco && ponto ? "<dot/>" : ""}${terco ? tres : ""}</note>`
      + (sorte(15) ? "" : `<backup><duration>${sorte(20)}</duration></backup>`);
  }).join("");
  const pagina = () => porLinhas(...[0, 1, 2].map(() => linhaDe("",
    `<attributes><divisions>12</divisions></attributes>${CHEIO.replaceAll("<duration>4", "<duration>12")}`,
    ...Array.from({ length: 2 + sorte(3) }, compasso))));
  for (let k = 0; k < 150; k++)
    for (const [i, c] of foto(pagina(), pagina(), pagina()).conteudo.compassos.entries()) {
      const total = c.eventos.reduce((s, e) => s + e.duracao, 0);
      if (total !== c.duracao) throw new Error(`rodada ${k}, compasso ${i}: ${total} de ${c.duracao}`);
    }
});

test("nota repetida em duas vozes é uma melodia só", () => {
  const voltar = "<backup><duration>8</duration></backup>";
  const m = linha("C5 quarter, D5 quarter, E5 quarter") + voltar
    + linha("D5 quarter, E5 quarter, F5 quarter").replaceAll("<voice>1", "<voice>2");
  const r = foto(xml(QUATRO + CHEIO, m));
  expect(notas(r.conteudo)[1]).toBe("C5:1 D5:1 E5:1 F5:1");
  expect(doCompasso(r, 1)).not.toEqual([]);
});

test("altura em linha suplementar só passa sem aviso se todas concordam", () => {
  const com = (n: string) => porLinhas(linhaDe("", linha(`${n} half, G4 half`)));
  const r = foto(com("A5"), com("A5"), com("A5"), com("B5"));
  expect(notas(r.conteudo)[0]).toBe("A5:2 G4:2");
  expect(doCompasso(r, 0).join()).toContain("outra altura");
});

test("compasso em que nada foi lido e linha sem armadura ficam marcados", () => {
  const lido = porLinhas(linhaDe(armadura(4), CHEIO, ""), linhaDe("", CHEIO));
  const r = foto(lido, lido, lido);
  expect(doCompasso(r, 1).join()).toContain("Nada foi reconhecido");
  expect(r.conteudo.compassos.at(-1)!.quintas).toBe(4);
  expect(doCompasso(r, 2).join()).toContain("não foi lida");
});

test("clave trocada em uma linha é relida em Sol, sem perder a armadura", () => {
  const certa = porLinhas(linhaDe(armadura(-1), linha("F4 half, B4 half").replace("<step>B</step>", "<step>B</step><alter>-1</alter>")));
  const clave = "<clef><sign>F</sign><line>4</line></clef>";
  const r = foto(certa, certa, porLinhas(linhaDe(clave, linha("A2 half, D3 half"))));
  expect(r.conteudo.compassos.map((c) => escrever([c]))).toEqual(["65:20160 70:20160"]);
  expect(doCompasso(r, 0)).toEqual([]);
});

test("armadura diferente em uma linha só é erro; a que continua vale", () => {
  const l = (n: number) => linhaDe(n ? armadura(n) : "", CHEIO, CHEIO);
  const lido = porLinhas(l(0), l(-1), l(0), l(2), l(2));
  const r = foto(lido, lido, lido);
  expect(r.conteudo.compassos.map((c) => c.quintas)).toEqual([0, 0, 0, 0, 0, 0, 2, 2, 2, 2]);
  expect(doCompasso(r, 2).join()).toContain("Mantive a anterior");
  expect(doCompasso(r, 5).join()).toContain("armadura muda nesta linha");
});

test("mudança de fórmula aparece pela soma das durações, com aviso", () => {
  const tres = linha("C5 half, D5 quarter");
  const lido = porLinhas(linhaDe("", CHEIO, CHEIO, CHEIO, CHEIO), linhaDe("", ...new Array<string>(5).fill(tres)));
  const r = foto(lido, lido, lido);
  expect(r.conteudo.compassos.map((c) => c.tempos)).toEqual([4, 4, 4, 4, 3, 3, 3, 3, 3]);
  expect(doCompasso(r, 4).join()).toContain("muda para 3/4");
  expect(r.avisos.filter((a) => a.compasso !== null)).toHaveLength(1);
  // A fórmula escolhida pelo usuário vale desde o começo.
  const escolhida = importar([{ nome: "f", foto: true, leituras: [lido] }], "Foto", { tempos: 2, unidade: 4 });
  expect(escolhida.conteudo.compassos[0]).toMatchObject({ tempos: 2, unidade: 4 });
});

test("dois compassos diferentes não bastam para mudar a fórmula", () => {
  const tres = linha("C5 half, D5 quarter");
  const lido = porLinhas(linhaDe("", CHEIO, CHEIO, tres, tres, CHEIO, CHEIO));
  expect(foto(lido, lido).conteudo.compassos.every((c) => c.tempos === 4)).toBe(true);
});

test("ponto de aumento perdido volta só onde a escrita o pede", () => {
  const r = foto(xml(QUATRO + CHEIO, linha("C5 half, D5 quarter, E5 eighth"), CHEIO));
  expect(notas(r.conteudo)[1]).toBe("C5:2 D5:1.5 E5:0.5");
  expect(doCompasso(r, 1).join()).toContain("Faltava um ponto de aumento");
});

test("vozes sobrepostas nunca passam sem aviso, mesmo com leituras iguais", () => {
  const dupla = `${DUAS}<backup><duration>8</duration></backup>`;
  const lido = porLinhas(linhaDe("", CHEIO, dupla, CHEIO));
  const r = foto(lido, lido, lido);
  expect([0, 1, 2].map((c) => doCompasso(r, c).length)).toEqual([0, 1, 0]);
});

test("linha não lida: outra leitura a cobre; sem nenhuma, fica um compasso marcado", () => {
  const l = linhaDe("", CHEIO, CHEIO);
  const coberta = foto(porLinhas(l, null, l), porLinhas(l, l, l), porLinhas(l, l, l));
  expect(coberta.conteudo.compassos).toHaveLength(6);
  const perdida = foto(porLinhas(l, null, l), porLinhas(l, null, l));
  expect(perdida.conteudo.compassos).toHaveLength(5);
  expect(doCompasso(perdida, 2).join()).toContain("linha inteira");
  expect(perdida.lugares.map((x) => x?.linha)).toEqual([0, 0, 1, 2, 2]);
  expect(foto(xml(QUATRO + CHEIO)).lugares).toEqual([null]);
});

test("partes que se alternam são a mesma pauta com nomes diferentes", () => {
  const pausa = '<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>';
  const duas = `<score-partwise><part id="P1"><measure>${QUATRO + CHEIO}</measure><measure>${pausa}</measure></part>`
    + `<part id="P2"><measure>${QUATRO + pausa}</measure><measure>${DUAS}</measure></part></score-partwise>`;
  expect(notas(foto(duas).conteudo)).toEqual(["C5:1 D5:1 E5:1 F5:1", "C5:2 D5:2"]);
});

test("lugar de cada compasso na linha vem do desenho, e por igual sem ele", () => {
  const { lugares } = foto(...porLinha.jingle88_limpa.leituras);
  const quarta = lugares.filter((x) => x?.linha === 3);
  expect(quarta[0]!.inicio).toBe(0);
  expect(quarta.at(-1)!.fim).toBeCloseTo(1);
  quarta.slice(1).forEach((x, k) => expect(x!.inicio).toBeCloseTo(quarta[k]!.fim));
  const mudanca = foto(...porLinha.jingle88_limpa.leituras).conteudo.compassos.findIndex((c) => c.tempos === 3);
  expect(lugares[mudanca]!.linha).toBe(3);
  const l = porLinhas(linhaDe("", CHEIO, CHEIO));
  expect(foto(l, l).lugares.map((x) => [x!.inicio, x!.fim])).toEqual([[0, 0.5], [0.5, 1]]);
});
