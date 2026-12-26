import { expect, test } from "vitest";
import { criarPlaneta } from "../galaxia/orbitas";
import { MEIO_CAMPO, esferaNaDirecao, matizDoTom, noEspaco } from "./cenario";

test("o objeto cai no centro e no tamanho do lugar reservado", () => {
  const altura = 2 * Math.tan(MEIO_CAMPO) * 10;
  expect(noEspaco({ x: 0, y: 0, w: 1000, h: 500 }, 1000, 500, 10)).toMatchObject({ x: 0, y: 0 });
  const canto = noEspaco({ x: 0, y: 0, w: 500, h: 250 }, 1000, 500, 10);
  expect(canto.h).toBeCloseTo(altura / 2);
  expect(canto.x).toBeCloseTo(-altura / 2);
  expect(canto.y).toBeCloseTo(altura / 4);
});

test("a borda do planeta fica no horizonte pedido", () => {
  // Pouso: a borda de cima da esfera precisa coincidir com o horizonte.
  const [horizonte, abertura, raio] = [0.15, 1, 100];
  const p = esferaNaDirecao(0, horizonte - abertura, abertura, raio);
  const distancia = Math.hypot(p.x, p.y, p.z);
  expect(Math.asin(raio / distancia)).toBeCloseTo(abertura);
  expect(Math.atan2(p.y, -p.z) + abertura).toBeCloseTo(horizonte);
  expect(distancia).toBeGreaterThan(raio);
});

test("a cor do tom é a mesma do planeta na galáxia", () => {
  for (const quintas of [-7, -1, 0, 2, 7])
    expect(criarPlaneta({ id: 1, tom: quintas, tonalidade_quintas: 0, compassos: 8, segundos_treinados: 0, favorita: false } as never).matiz)
      .toBeCloseTo(matizDoTom(quintas));
});
