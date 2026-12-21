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
  expect(escrita(e)).toEqual(["Ré5:1 Fá♯5:1 Lá5:1 -:0.5 Dó♯5:0.5"]);
  expect(e.noFim).toBe(true);
  const mais = digitar(e, "2 b");
  expect(escrita(mais)[1]).toBe("Si4:2 -:2");
  expect(digitar(mais, "C-z").conteudo).toEqual(e.conteudo);
});

test("figura escolhida em pausa vale para a próxima nota; em nota, muda a nota", () => {
  let e = digitar(novo(), "4 a");
  expect(escrita(e)[0]).toMatch(/^Lá4:0.5 /);
  e = digitar(e, "arrowleft 3 .");
  expect(escrita(e)[0]).toMatch(/^Lá4:1.5 /);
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
