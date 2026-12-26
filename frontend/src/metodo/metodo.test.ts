import { expect, test } from "vitest";
import type { AndamentoLicao } from "../api";
import { MIDI_MAX, MIDI_MIN, alteracaoDaArmadura, midi } from "../musica/alturas";
import { digitar } from "../musica/digitacao";
import { criarExecucao } from "../musica/execucao";
import { feitasEm, planejarHoje, progressoDe, vizinhas } from "./andamento";
import { LICOES, NIVEIS, acharLicao } from "./niveis";
import { type IdMusica, REPERTORIO, escrever, musicaDe } from "./repertorio";

const IDS = Object.keys(REPERTORIO) as IdMusica[];

test.each(IDS)("%s: compassos fecham e tudo cabe na primeira posição", (id) => {
  const m = musicaDe(id);
  const cheio = m.compassos[1]!.duracao;
  const [primeiro, ultimo] = [m.compassos[0]!, m.compassos.at(-1)!];
  // A anacruse e o final se completam.
  if (primeiro.duracao < cheio) expect(primeiro.duracao + ultimo.duracao).toBe(cheio);
  else expect(ultimo.duracao).toBe(cheio);
  for (const e of m.compassos.flatMap((c) => c.eventos)) {
    if (!e.altura) continue;
    expect(midi(e.altura)).toBeGreaterThanOrEqual(MIDI_MIN);
    expect(midi(e.altura)).toBeLessThanOrEqual(MIDI_MAX);
  }
  const x = criarExecucao(m, digitar(m.compassos));
  expect(x.notas.every((n) => n.digitada?.digitacao)).toBe(true);
});

test("fora da armadura só os acidentes que estão no livro", () => {
  const fora = Object.fromEntries(IDS.flatMap((id) => {
    const m = musicaDe(id);
    const n = m.compassos.flatMap((c, k) => c.eventos.flatMap((e) =>
      (e.altura && e.altura.alteracao !== alteracaoDaArmadura(e.altura.letra, c.quintas) ? [`${k + 1}${e.altura.letra}`] : [])));
    return n.length ? [[id, [...new Set(n)]]] : [];
  }));
  expect(fora).toEqual({
    "minueto-1": ["10C", "12C", "15C"], "minueto-2": ["23D", "24D"], "minueto-3": ["20C", "21C", "23C"], judas: ["13D", "15C"],
  });
});

test("a notação recusa o que não fecha ou não existe", () => {
  const base = { titulo: "x", compositor: null, tempos: 4, unidade: 4, quintas: 0, bpm: 60 };
  expect(() => escrever({ ...base, notas: "C5:4 | C5:3 | C5:4" })).toThrow("compasso 2");
  expect(() => escrever({ ...base, notas: "C5:4 C5" })).toThrow("compasso 1");
  expect(() => escrever({ ...base, notas: "H5:4" })).toThrow("mal escrita");
  expect(() => escrever({ ...base, notas: "C5:2.5" })).toThrow("sem figura");
  expect(() => escrever({ ...base, notas: "C5/4" })).toThrow("Quarto dedo");
});

test("o exercício do quarto dedo usa o quarto dedo", () => {
  const m = musicaDe("quarto-dedo");
  const x = criarExecucao(m, digitar(m.compassos));
  expect(x.notas.filter((n) => n.digitada!.digitacao!.dedo === 4)).toHaveLength(4);
});

test("lições: códigos únicos e válidos, páginas dentro do livro", () => {
  const ids = LICOES.map((x) => x.licao.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(NIVEIS.map((n) => n.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const { nivel, licao } of LICOES) {
    // A mesma regra do servidor.
    expect(licao.id).toMatch(/^v(10|[1-9])-[a-z0-9-]{1,40}$/);
    expect(licao.id.startsWith(`v${nivel.numero}-`)).toBe(true);
    expect(licao.passos.length).toBeGreaterThan(0);
    expect(licao.ler?.length ?? 0).toBeLessThanOrEqual(20);
    for (const r of [...licao.paginas, ...licao.ler ?? []]) {
      expect(r.pagina >= 1 && r.pagina <= 285 && r.de >= 0 && r.ate <= 1 && r.ate - r.de >= 0.05).toBe(true);
    }
  }
  // Toda música escrita aqui é usada em alguma lição.
  expect(LICOES.flatMap((x) => x.licao.musica ?? []).sort()).toEqual([...IDS].sort());
});

const andamento = (id: string, mais: Partial<AndamentoLicao> = {}): [string, AndamentoLicao] => [id, {
  id, pronta: "marcada", estrelas: 0, percentual: null, velocidade: null, partitura: null, importacao: null,
  segundos_treinados: 0, ultimo_treino: null, ...mais,
}];

test("treino de hoje: a primeira por fazer e a peça há mais tempo parada", () => {
  expect(planejarHoje(new Map())).toMatchObject({ atual: { licao: { id: "v1-postura" } }, rever: null });
  const a = new Map([
    andamento("v1-postura"), andamento("v1-cordas-soltas", { partitura: 7, ultimo_treino: "2026-12-20T10:00:00Z" }),
    andamento("v1-ritmos", { partitura: 8, ultimo_treino: "2026-12-01T10:00:00Z" }),
    andamento("v1-dedos-la", { pronta: null, partitura: 9 }),
  ]);
  expect(planejarHoje(a)).toMatchObject({ atual: { licao: { id: "v1-dedos-la" } }, rever: { partitura: 8 } });
  expect(feitasEm(NIVEIS[0]!, a)).toBe(3);
  expect(progressoDe(NIVEIS[1]!, a)).toBe(0);
  const tudo = new Map(LICOES.map((x) => andamento(x.licao.id)));
  expect(planejarHoje(tudo).atual).toBeNull();
  expect(progressoDe(NIVEIS[0]!, tudo)).toBe(1);
});

test("a lição seguinte atravessa os níveis", () => {
  expect(vizinhas("v1-postura").anterior).toBeNull();
  expect(vizinhas("v1-gavotte").proxima?.id).toBe("v2-som");
  expect(vizinhas("v10-rondeau").proxima).toBeNull();
  expect(acharLicao("nada")).toBeNull();
});
