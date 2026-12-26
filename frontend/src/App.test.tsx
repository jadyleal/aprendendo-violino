import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { nomeTonalidade } from "./musica/tonalidade";

const PARTITURA = {
  id: 1, titulo: "Primeiros Passos", compositor: null, origem: "exemplo", favorita: false,
  compassos: 8, notas: 26, bpm: 72, formula_compasso: "4/4",
  tonalidade_quintas: 2, tonalidade_modo: "maior",
  tom: null, segundos_treinados: 0, ultimo_treino: null, retomar_compasso: null,
};
const LOCAL = { liberado: true, endereco_celular: "http://192.168.0.10:8000", pin: "012345", seguro: true };
const REMOTO = { liberado: true, endereco_celular: null, pin: null, seguro: true };

/** Cada chamada consome a próxima resposta da rota; a última se repete. */
function simularApi(rotas: Record<string, [number, unknown][]>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, opcoes?: RequestInit) => {
    const fila = rotas[`${opcoes?.method ?? "GET"} ${url}`];
    if (!fila) throw new Error(`Rota inesperada: ${url}`);
    const [status, corpo] = fila.length > 1 ? fila.shift()! : fila[0]!;
    return new Response(JSON.stringify(corpo), { status });
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("no computador mostra a biblioteca e como abrir no celular", async () => {
  simularApi({ "GET /api/acesso": [[200, LOCAL]], "GET /api/partituras": [[200, [PARTITURA]]] });
  render(<App />);
  await screen.findByText("Primeiros Passos");
  screen.getByText("Ré maior · 4/4 · 72 BPM · 8 compassos · 26 notas");
  screen.getByText("012345");
  screen.getByText("http://192.168.0.10:8000");
});

test("biblioteca: continuar, buscar, favoritar e desfazer se falhar", async () => {
  const outra = {
    ...PARTITURA, id: 2, titulo: "Canção de Ninar", compositor: "Brahms",
    segundos_treinados: 750, ultimo_treino: "2026-12-20T10:00:00Z", retomar_compasso: 6,
  };
  simularApi({
    "GET /api/acesso": [[200, LOCAL]], "GET /api/partituras": [[200, [outra, PARTITURA]]],
    "PUT /api/partituras/1/favorita": [[200, null], [500, null]],
  });
  render(<App />);
  const continuar = await screen.findByText("Continuar treinando");
  expect(continuar.closest("a")!.getAttribute("href")).toBe("#/partitura/2/treinar");
  screen.getByText("Do compasso 7");
  screen.getByText("Treino: 13 min");
  fireEvent.change(screen.getByLabelText("Buscar por título ou compositor"), { target: { value: "cancao" } });
  expect(screen.queryByText("Primeiros Passos")).toBeNull();
  fireEvent.change(screen.getByLabelText("Buscar por título ou compositor"), { target: { value: "" } });
  const estrela = () => screen.getByLabelText("Favoritar Primeiros Passos");
  fireEvent.click(estrela());
  expect(estrela().getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByText("★ Favoritas"));
  expect(screen.queryByLabelText("Favoritar Canção de Ninar")).toBeNull();
  fireEvent.click(screen.getByText("★ Favoritas"));
  await new Promise((r) => setTimeout(r));
  fireEvent.click(estrela());
  await screen.findByRole("alert");
});

test("excluir pergunta, some da lista e avisa se falhar", async () => {
  const importada = { ...PARTITURA, id: 2, titulo: "Noite Feliz", origem: "importada" };
  simularApi({
    "GET /api/acesso": [[200, LOCAL]], "GET /api/partituras": [[200, [importada, PARTITURA]]],
    "DELETE /api/partituras/2": [[500, null], [200, null]],
    "DELETE /api/partituras/1": [[404, { detail: "Partitura não encontrada." }]],
  });
  const perguntar = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  vi.stubGlobal("confirm", perguntar);
  render(<App />);
  const botao = await screen.findByLabelText("Excluir Noite Feliz");
  fireEvent.click(botao);
  expect(perguntar.mock.calls[0]![0]).toMatch(/Noite Feliz.*original/s);
  fireEvent.click(botao);
  await screen.findByText(/Não foi possível excluir “Noite Feliz”/);
  screen.getByLabelText("Excluir Noite Feliz");
  fireEvent.click(botao);
  await screen.findByText("“Noite Feliz” foi excluída.");
  expect(screen.queryByLabelText("Excluir Noite Feliz")).toBeNull();
  expect(document.activeElement?.textContent).toBe("Biblioteca");
  // Já excluída em outro aparelho.
  fireEvent.click(screen.getByLabelText("Excluir Primeiros Passos"));
  await screen.findByText("Nenhuma partitura salva.");
});

test("a cópia de segurança só aparece no computador e mostra o erro", async () => {
  simularApi({
    "GET /api/acesso": [[200, LOCAL]], "GET /api/partituras": [[200, [PARTITURA]]],
    "POST /api/copia": [[422, { detail: "Este arquivo não é uma cópia." }], [200, { musicas: 3, anterior: "copias/x.zip" }]],
  });
  vi.stubGlobal("confirm", () => true);
  render(<App />);
  const campo = await screen.findByLabelText("Restaurar cópia");
  const enviar = () => fireEvent.change(campo, { target: { files: [new File(["x"], "c.zip")] } });
  enviar();
  await screen.findByText("Este arquivo não é uma cópia.");
  enviar();
  await screen.findByText(/3 músicas restauradas/);
  cleanup();
  simularApi({ "GET /api/acesso": [[200, REMOTO]], "GET /api/partituras": [[200, [PARTITURA]]] });
  render(<App />);
  await screen.findByText("Primeiros Passos");
  expect(screen.queryByText("Cópia de segurança")).toBeNull();
});

test("no celular pede o PIN, mostra o erro e depois libera", async () => {
  simularApi({
    "GET /api/acesso": [[200, { ...REMOTO, liberado: false }]],
    "POST /api/acesso": [[401, { detail: "PIN incorreto." }], [200, REMOTO]],
    "GET /api/partituras": [[200, [PARTITURA]]],
  });
  render(<App />);
  const campo = await screen.findByLabelText("PIN de 6 dígitos");
  fireEvent.change(campo, { target: { value: "111111" } });
  fireEvent.click(screen.getByText("Entrar"));
  await screen.findByText("PIN incorreto.");
  fireEvent.change(campo, { target: { value: "012345" } });
  fireEvent.click(screen.getByText("Entrar"));
  await screen.findByText("Primeiros Passos");
  expect(screen.queryByText("Abrir no celular")).toBeNull();
});

test("sem servidor avisa e permite tentar de novo", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError()));
  render(<App />);
  await screen.findByText(/Verifique se o servidor está ligado/);
  simularApi({ "GET /api/acesso": [[200, LOCAL]], "GET /api/partituras": [[200, []]] });
  fireEvent.click(screen.getByText("Tentar de novo"));
  await screen.findByText("Nenhuma partitura salva.");
});

test("nomes de tonalidade", () => {
  expect(nomeTonalidade(0, "maior")).toBe("Dó maior");
  expect(nomeTonalidade(0, "menor")).toBe("Lá menor");
  expect(nomeTonalidade(-3, "maior")).toBe("Mi♭ maior");
  expect(nomeTonalidade(3, "menor")).toBe("Fá♯ menor");
  expect(() => nomeTonalidade(8, "maior")).toThrow(RangeError);
});

test("teoria: a estrela acende com cinco certas seguidas e aponta a próxima lição", async () => {
  location.hash = "#/teoria/ritmo";
  const resposta = (seguidas: number, acesa = false): [number, unknown] => [200, { topico: "ritmo", seguidas, acesa }];
  simularApi({
    "GET /api/acesso": [[200, LOCAL]], "GET /api/licoes": [[200, [{ topico: "ritmo", seguidas: 3, acesa: false }]]],
    "POST /api/licoes/ritmo/respostas": [resposta(4), [500, null], resposta(5, true)],
  });
  render(<App />);
  await screen.findByText("3 de 5 certas seguidas.");
  const responder = () => fireEvent.click(document.querySelector(".opcoes button")!);
  responder();
  await screen.findByText("4 de 5 certas seguidas.");
  fireEvent.click(screen.getByText("Próxima pergunta"));
  responder();
  await screen.findByText(/Esta resposta não foi guardada/);
  screen.getByText("4 de 5 certas seguidas.");
  fireEvent.click(screen.getByText("Próxima pergunta"));
  responder();
  await screen.findByText("Estrela acesa!");
  expect(screen.getByText("Próxima: Compassos →").getAttribute("href")).toBe("#/teoria/compasso");
  expect(screen.queryByText(/não foi guardada/)).toBeNull();
  location.hash = "";
});

test("afinador: sem microfone ainda dá os sons, e a corda escolhida muda o alvo", async () => {
  location.hash = "#/afinador";
  simularApi({ "GET /api/acesso": [[200, LOCAL]] });
  render(<App />);
  await screen.findByText("Usar o microfone neste aparelho");
  expect(screen.queryByRole("button", { name: "Ligar microfone" })).toBeNull();
  screen.getByLabelText("Ouvir a Lá");
  const sol = screen.getByRole("button", { name: /^Sol/ });
  fireEvent.click(sol);
  expect(sol.getAttribute("aria-pressed")).toBe("true");
  screen.getByText("196,0 Hz é o som certo");
  fireEvent.click(sol);
  screen.getByText(/descobre a corda sozinho/);
  location.hash = "";
});

const andamento = (id: string, mais = {}) => ({
  id, pronta: null, estrelas: 0, percentual: null, velocidade: null, partitura: null, importacao: null,
  segundos_treinados: 0, ultimo_treino: null, ...mais,
});

test("trilha do método: sugere o treino, pede o livro e respeita o celular", async () => {
  location.hash = "#/metodo";
  const licoes = [andamento("v1-postura", { pronta: "marcada" }), andamento("v1-cordas-soltas", { pronta: "medida", estrelas: 2, partitura: 5 })];
  simularApi({ "GET /api/acesso": [[200, LOCAL]], "GET /api/metodo": [[200, { livro: false, licoes }]] });
  render(<App />);
  expect((await screen.findByText("Ritmos curtos")).closest("a")!.getAttribute("href")).toBe("#/metodo/licao/v1-ritmos");
  expect(screen.getByText("Rever: Cordas soltas: Lá e Mi").closest("a")!.getAttribute("href")).toBe("#/partitura/5/treinar");
  screen.getByText("2 de 30 lições prontas");
  screen.getByLabelText("PDF com os volumes 1 a 10");
  cleanup();
  simularApi({ "GET /api/acesso": [[200, REMOTO]], "GET /api/metodo": [[200, { livro: false, licoes }]] });
  render(<App />);
  await screen.findByText("Adicione o PDF pelo computador.");
  location.hash = "";
});

test("lição do método: marca, desmarca e mostra o erro", async () => {
  location.hash = "#/metodo/licao/v1-allegro";
  const rota = "PUT /api/metodo/licoes/v1-allegro";
  simularApi({
    "GET /api/acesso": [[200, LOCAL]], "GET /api/metodo": [[200, { livro: true, licoes: [] }]],
    [rota]: [[500, null], [200, andamento("v1-allegro", { pronta: "marcada" })], [200, andamento("v1-allegro")]],
    "POST /api/metodo/licoes/v1-allegro/importar": [[422, { detail: "O leitor não está instalado." }]],
  });
  render(<App />);
  fireEvent.click(await screen.findByText("Marcar como pronta"));
  await screen.findByRole("alert");
  await waitFor(() => fireEvent.click(screen.getByText("Marcar como pronta")));
  await screen.findByText(/Pronta, marcada por você/);
  fireEvent.click(screen.getByText("Desmarcar"));
  await screen.findByText("Marcar como pronta");
  expect(screen.getByAltText("Allegro, página 14 do PDF").getAttribute("src")).toBe("/api/metodo/paginas/14?de=0&ate=0.47");
  fireEvent.click(screen.getByText("Trazer do meu livro"));
  await screen.findByText("O leitor não está instalado.");
  location.hash = "";
});

test("teoria sem 3D mostra as lições em lista, com o que já foi aceso", async () => {
  location.hash = "#/teoria";
  simularApi({
    "GET /api/acesso": [[200, LOCAL]], "GET /api/licoes": [[200, [{ topico: "pauta", seguidas: 5, acesa: true }]]],
  });
  render(<App />);
  await screen.findByText("Estrela acesa");
  screen.getByText(/1 de 6 estrelas acesas/);
  expect(screen.getAllByText("Apagada")).toHaveLength(5);
  location.hash = "";
});
