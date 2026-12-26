import { expect, test } from "vitest";
import type { ResumoPartitura } from "../api";
import { criarPlaneta, lugarNaGalaxia, orbitasUsadas, raioDaOrbita } from "./orbitas";

const MUSICA: ResumoPartitura = {
  id: 1, titulo: "T", compositor: null, origem: "criada", favorita: false, compassos: 8, notas: 20, bpm: 60,
  formula_compasso: "4/4", tonalidade_quintas: 0, tonalidade_modo: "maior", tom: null,
  segundos_treinados: 0, ultimo_treino: null, retomar_compasso: null,
};

test.each([1, 5, 6, 14, 60])("com %i músicas, nenhum planeta encosta em outro", (total) => {
  const pontos = Array.from({ length: total }, (_, k) => {
    const { orbita, angulo } = lugarNaGalaxia(k, total);
    const r = raioDaOrbita(orbita);
    return [Math.cos(angulo) * r, Math.sin(angulo) * r] as const;
  });
  // O maior planeta tem raio 1,25; o sol, 1,3.
  pontos.forEach(([x, y], i) => {
    expect(Math.hypot(x, y)).toBeGreaterThan(3);
    pontos.slice(i + 1).forEach(([a, b]) => expect(Math.hypot(x - a, y - b)).toBeGreaterThan(2.6));
  });
  expect(orbitasUsadas(total)).toBeGreaterThan(0);
});

test("tamanho, brilho e cor seguem a música", () => {
  const p = criarPlaneta(MUSICA);
  expect(p.brilho).toBe(0);
  expect(criarPlaneta({ ...MUSICA, compassos: 80 }).raio).toBeGreaterThan(p.raio);
  expect(criarPlaneta({ ...MUSICA, compassos: 5000 }).raio).toBe(1.25);
  expect(criarPlaneta({ ...MUSICA, segundos_treinados: 99999 }).brilho).toBe(1);
  // O tom escolhido para tocar muda a cor; seis sustenidos e seis bemóis soam iguais.
  expect(criarPlaneta({ ...MUSICA, tom: 3 }).matiz).not.toBe(p.matiz);
  expect(criarPlaneta({ ...MUSICA, tom: 6 }).matiz).toBeCloseTo(criarPlaneta({ ...MUSICA, tom: -6 }).matiz);
  expect(orbitasUsadas(0)).toBe(0);
});
