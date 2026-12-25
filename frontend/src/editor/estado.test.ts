import { expect, test } from "vitest";
import { nomeAltura } from "../musica/alturas";
import { criarConteudo } from "../musica/edicao";
import { type Acao, type EstadoEditor, acaoDaTecla, iniciar, reduzir } from "./estado";

const novo = (quantidade = 1, quintas = 0) => iniciar(criarConteudo({
  titulo: "T", compositor: null, tempos: 4, unidade: 4, quintas, modo: "maior", bpm: 60, quantidade,
}));

/** Digita como no teclado: "3 d e . f" */
function digitar(e: EstadoEditor, teclas: string): EstadoEditor {
  return teclas.split(" ").reduce((s, tecla) => {
    const shiftKey = tecla.startsWith("S-");
    const ctrlKey = tecla.startsWith("C-");
    const key = tecla.replace(/^[SC]-/, "");
    const acao = acaoDaTecla({ key, shiftKey, ctrlKey, metaKey: false, altKey: false });
    if (!acao) throw new Error(`Tecla sem ação: ${tecla}`);
    return reduzir(s, acao);
  }, e);
}
const escrita = (e: EstadoEditor) => e.conteudo.compassos.map((c) => c.eventos
  .map((x) => `${x.altura ? nomeAltura(x.altura) : "-"}:${x.duracao / 10080}`).join(" "));

test("escreve em sequência, segue a armadura e cria compasso no fim", () => {
  const e = digitar(novo(1, 2), "3 d f a 4 p c");
  expect(escrita(e)).toEqual(["Ré5:1 Fá♯5:1 Lá5:1 -:0.5 Dó♯6:0.5"]);
  expect(e.noFim).toBe(true);
  const mais = digitar(e, "2 b");
  expect(escrita(mais)[1]).toBe("Si5:2 -:2");
  expect(digitar(mais, "C-z").conteudo).toEqual(e.conteudo);
});

test("figura escolhida em pausa vale para a próxima nota; em nota, muda a nota", () => {
  let e = digitar(novo(), "4 a");
  expect(escrita(e)[0]).toMatch(/^Lá4:0.5 /);
  e = digitar(e, "arrowleft 3 .");
  expect(escrita(e)[0]).toMatch(/^Lá4:1.5 /);
});

test("notas acima da primeira posição podem ser escritas e corrigidas", () => {
  let e = digitar(novo(1, 4), "4 b S-arrowup e");
  e = digitar(e, "arrowleft arrowleft");
  while (e.conteudo.compassos[0]!.eventos[0]!.altura!.oitava < 5) e = digitar(e, "S-arrowup");
  const trocar = (letra: "C" | "D" | "E") => escrita(reduzir(e, { tipo: "trocar", letra }))[0]!.split(":")[0];
  expect([trocar("C"), trocar("D"), trocar("E")]).toEqual(["Dó♯6", "Ré♯6", "Mi6"]);
});

test("altura: grau, oitava e acidentes", () => {
  let e = digitar(novo(1, 1), "3 e arrowleft arrowup");
  expect(escrita(e)[0]).toMatch(/^Fá♯5/);
  e = digitar(e, "0 S-arrowdown");
  expect(escrita(e)[0]).toMatch(/^Fá4/);
});

test("operação impossível avisa e não muda nada", () => {
  const e = digitar(novo(), "3 d e f g arrowleft");
  const antes = e.conteudo;
  const depois = digitar(e, "1");
  expect(depois.aviso).toMatch(/não cabe/);
  expect(depois.conteudo).toBe(antes);
  expect(digitar(depois, "arrowleft").aviso).toBeNull();
});

test("tercina recebe três notas e a entrada segue com a figura normal", () => {
  const e = digitar(novo(), "3 d arrowleft t d e f g");
  expect(escrita(e)[0]).toMatch(/^Ré5:0.333\d* Mi5:0.333\d* Fá5:0.333\d* Sol5:1 /);
});

test("desfazer, refazer e texto agrupado", () => {
  const acoes: Acao[] = [
    { tipo: "texto", campo: "titulo", valor: "A" },
    { tipo: "texto", campo: "titulo", valor: "AB" },
  ];
  const e = acoes.reduce(reduzir, novo());
  expect(e.conteudo.titulo).toBe("AB");
  const desfeito = digitar(e, "C-z");
  expect(desfeito.conteudo).toBe(e.salvo);
  expect(digitar(desfeito, "C-y").conteudo.titulo).toBe("AB");
});

test("seleção continua válida ao remover o último compasso", () => {
  let e = reduzir(novo(2), { tipo: "selecionar", posicao: { c: 1, i: 0 } });
  e = reduzir(e, { tipo: "removerCompasso" });
  expect(e.selecao).toEqual({ c: 0, i: 0 });
  expect(reduzir(e, { tipo: "removerCompasso" }).aviso).toMatch(/pelo menos um/);
});

const agir = (e: EstadoEditor, ...acoes: Acao[]) => acoes.reduce(reduzir, e);
const ir = (i: number): Acao => ({ tipo: "selecionar", posicao: { c: 0, i } });

test("trocar muda a nota no lugar, sem avançar, e transforma pausa em nota", () => {
  const e = digitar(novo(), "3 c d");
  const f = agir(e, ir(0), { tipo: "trocar", letra: "E" });
  expect(escrita(f)).toEqual(["Mi5:1 Ré5:1 -:2"]);
  expect(f.selecao).toEqual({ c: 0, i: 0 });
  expect(escrita(agir(e, ir(2), { tipo: "trocar", letra: "G" }))[0]).toMatch(/^Dó5:1 Ré5:1 Sol\d:2$/);
});

test("adicionar usa a pausa que houver depois, empurrando as notas do meio", () => {
  const e = digitar(novo(), "3 c d");
  const depois = agir(e, ir(0), { tipo: "adicionar", onde: "depois" });
  expect(escrita(depois)).toEqual(["Dó5:1 Dó5:1 Ré5:1 -:1"]);
  expect(depois.selecao.i).toBe(1);
  const antes = agir(e, ir(1), { tipo: "adicionar", onde: "antes" }, { tipo: "trocar", letra: "B" });
  expect(escrita(antes)).toEqual(["Dó5:1 Si4:1 Ré5:1 -:1"]);
  expect(agir(depois, { tipo: "desfazer" }).conteudo).toEqual(e.conteudo);
});

test("adicionar sem pausa divide a nota ao meio", () => {
  // O caso real: Ré, Si, Lá e Sol em colcheias, lido com o Lá em semínima.
  const e = agir(digitar(novo(), "4 d b 3 a 2 g"), ir(2), { tipo: "adicionar", onde: "depois" });
  expect(escrita(e)[0]).toMatch(/^Ré5:0.5 Si4:0.5 Lá4:0.5 Lá4:0.5 Sol4:2$/);
  expect(e.aviso).toBeNull();
});

test("remover puxa as notas seguintes e deixa a pausa no fim", () => {
  const e = digitar(novo(), "3 c d e f");
  expect(escrita(agir(e, ir(1), { tipo: "remover" }))).toEqual(["Dó5:1 Mi5:1 Fá5:1 -:1"]);
  const vazio = agir(digitar(novo(), "1 c"), ir(0), { tipo: "remover" });
  expect(escrita(vazio)).toEqual(["-:4"]);
});

test("nota de tercina não é adicionada nem removida: explica o motivo", () => {
  const e = agir(digitar(novo(), "3 c"), ir(0), { tipo: "tercina" });
  for (const a of [{ tipo: "remover" }, { tipo: "adicionar", onde: "depois" }] as Acao[]) {
    const r = agir(e, a);
    expect(r.aviso).toContain("tercina");
    expect(r.conteudo).toBe(e.conteudo);
  }
});
