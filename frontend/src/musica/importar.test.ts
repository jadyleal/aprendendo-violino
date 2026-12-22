import { expect, test } from "vitest";
import { midi } from "./alturas";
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