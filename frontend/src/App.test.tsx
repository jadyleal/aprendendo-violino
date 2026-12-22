import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { App } from "./App";
import { nomeTonalidade } from "./musica/tonalidade";

const PARTITURA = {
  id: 1, titulo: "Primeiros Passos", compositor: null, origem: "exemplo", favorita: false,
  compassos: 8, notas: 26, bpm: 72, formula_compasso: "4/4",
  tonalidade_quintas: 2, tonalidade_modo: "maior",
  tom: null, segundos_treinados: 0, ultimo_treino: null, retomar_compasso: null,
};
const LOCAL = { liberado: true, endereco_celular: "http://192.168.0.10:8000", pin: "012345" };
const REMOTO = { liberado: true, endereco_celular: null, pin: null };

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
