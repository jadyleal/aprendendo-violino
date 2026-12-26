/** Violino em 3D feito por contas, sem arquivo de modelo. Medidas em milímetros, como em medidas.ts. */

import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group,
  Mesh, MeshStandardMaterial, Path, SRGBColorSpace, Shape, SphereGeometry, Vector3,
} from "three";
import {
  CORDA_MM, ESPELHO_MM, abaulado, meiaLarguraDoEspelho, xDaCorda, zDaCorda, zDoEspelho,
} from "./medidas";

/** A borda de cima do corpo e a de baixo, contadas da pestana. */
const TOPO_CORPO = -133;
export const FUNDO_CORPO = -488;
export const TOPO_VOLUTA = 106;
const BORDA_Z = 18;
const CURVATURA = 15;

/** Meia largura do corpo, da base para cima: bojo de baixo, cintura e bojo de cima, com os bicos. */
const PERFIL: [y: number, w: number][][] = [
  [[0, 0], [3, 38], [13, 70], [34, 93], [65, 103.5], [95, 98.5], [117, 89], [128, 92]],
  [[128, 92], [134, 75], [150, 60], [174, 55], [196, 58], [212, 66], [222, 77]],
  [[222, 77], [233, 76], [255, 80.5], [283, 83.5], [312, 77], [336, 55], [350, 26], [355, 0]],
];

/** Fileiras do corpo, mais juntas onde a borda curva. */
function fileiras(): { y: number; w: number }[] {
  const lista: { y: number; w: number }[] = [];
  PERFIL.forEach((trecho, t) => {
    const curva = new CatmullRomCurve3(trecho.map(([y, w]) => new Vector3(w, y, 0)), false, "centripetal");
    curva.getPoints(36).slice(t ? 1 : 0).forEach((p) => {
      // A altura nunca volta: cada fileira tem uma largura só.
      lista.push({ y: Math.max(FUNDO_CORPO + p.y, lista.at(-1)?.y ?? -Infinity), w: Math.max(0, p.x) });
    });
  });
  return lista;
}
const FILEIRAS = fileiras();

export function larguraDoCorpo(y: number): number {
  const k = FILEIRAS.findIndex((f) => f.y >= y);
  if (k <= 0) return 0;
  const [a, b] = [FILEIRAS[k - 1]!, FILEIRAS[k]!];
  return a.w + (b.w - a.w) * (b.y === a.y ? 0 : (y - a.y) / (b.y - a.y));
}

/** Altura do tampo: chato na borda, abaulado no meio. */
function zDoTampo(x: number, y: number, w = larguraDoCorpo(y)): number {
  const lado = w ? Math.min(1, Math.abs(x) / w) : 1;
  const t = (y - FUNDO_CORPO) / (TOPO_CORPO - FUNDO_CORPO);
  const longo = Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * 1.35);
  return BORDA_Z + CURVATURA * longo * (0.5 + 0.5 * Math.cos(Math.PI * lado ** 0.9));
}

/** Superfície a partir de uma grade de pontos. */
function grade(linhas: number, colunas: number, ponto: (l: number, c: number) => Vector3, fechada = false) {
  const g = new BufferGeometry();
  const posicoes: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let l = 0; l < linhas; l++)
    for (let c = 0; c < colunas; c++) {
      const p = ponto(l, c);
      posicoes.push(p.x, p.y, p.z);
      uv.push(p.x / 220 + 0.5, p.y / 360);
      const lado = (c + 1) % colunas;
      if (l + 1 < linhas && (fechada || c + 1 < colunas)) {
        const [a, b, d, e] = [l * colunas + c, l * colunas + lado, (l + 1) * colunas + c, (l + 1) * colunas + lado];
        indices.push(a, b, d, b, e, d);
      }
    }
  g.setAttribute("position", new BufferAttribute(new Float32Array(posicoes), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Peça maciça: contornos fechados ligados um ao outro, com tampas. */
function peca(secoes: Vector3[][]): BufferGeometry {
  const n = secoes[0]!.length;
  const centro = (s: Vector3[]) => s.reduce((a, p) => a.add(p), new Vector3()).divideScalar(n);
  const [inicio, fim] = [centro(secoes[0]!), centro(secoes.at(-1)!)];
  const todas = [secoes[0]!.map(() => inicio), secoes[0]!, ...secoes, secoes.at(-1)!, secoes.at(-1)!.map(() => fim)];
  return grade(todas.length, n, (l, c) => todas[l]![c]!, true);
}

/** Madeira envernizada, com veios ao longo do corpo. */
function madeira(claro: string, escuro: string, atravessada: boolean): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 512;
  const g = tela.getContext("2d")!;
  g.fillStyle = claro;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = escuro;
  let semente = 7;
  const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 150; k++) {
    const x = sorte() * 512;
    const onda = 3 + sorte() * 5;
    g.globalAlpha = 0.05 + 0.13 * sorte();
    g.lineWidth = 0.6 + sorte() * 1.8;
    g.beginPath();
    for (let y = 0; y <= 512; y += 16) g.lineTo(x + Math.sin(y / 90 + k) * onda, y);
    g.stroke();
  }
  if (atravessada)
    // Ondas do bordo, a madeira do fundo.
    for (let y = 0; y < 512; y += 11 + sorte() * 12) {
      g.globalAlpha = 0.12 + 0.12 * sorte();
      g.lineWidth = 5 + sorte() * 6;
      g.beginPath();
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x / 60) * 5 + Math.abs(x - 256) * 0.06);
      g.stroke();
    }
  const t = new CanvasTexture(tela);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Escurece perto da borda, como o verniz antigo. */
function sombrear(g: BufferGeometry, fator: (x: number, y: number) => number) {
  const p = g.getAttribute("position");
  const cores = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) cores.fill(fator(p.getX(k), p.getY(k)), k * 3, k * 3 + 3);
  g.setAttribute("color", new BufferAttribute(cores, 3));
}

/** Metade direita do "f" do tampo: do furo de cima, perto do meio, ao de baixo, perto da borda. */
const EFE: [number, number][] = [
  [22, 29], [23, 37], [30, 40], [36, 31], [38, 10], [40, -12], [44, -30], [51, -36], [57, -31], [56, -23],
];

function efe(lado: 1 | -1): BufferGeometry {
  const curva = new CatmullRomCurve3(EFE.map(([x, y]) => new Vector3(x, y - CORDA_MM, 0)));
  const n = 60;
  return grade(n, 5, (l, c) => {
    const t = l / (n - 1);
    const p = curva.getPoint(t);
    const d = curva.getTangent(t);
    const meia = (0.9 + 2.3 * Math.sin(Math.PI * t) ** 1.5) * (c / 2 - 1) * lado;
    const [x, y] = [p.x - d.y * meia, p.y + d.x * meia];
    return new Vector3(x * lado, y, zDoTampo(x, y) + 0.35);
  });
}

/** Caixa e espiral da voluta. */
function voluta(): BufferGeometry[] {
  const retangulo = (y: number, frente: number, fundo: number, meia: number) => [
    new Vector3(-meia, y, frente), new Vector3(meia, y, frente), new Vector3(meia, y, fundo), new Vector3(-meia, y, fundo),
  ];
  const caixa = peca([
    retangulo(1, 6, -8.5, 11.5), retangulo(20, 4, -15, 11), retangulo(50, -4, -24, 9.6), retangulo(84, -18, -32, 7.5),
  ]);
  const centro = new Vector3(0, 86, -12);
  const voltas = 1.8 * 2 * Math.PI;
  const secoes = Array.from({ length: 72 }, (_, k) => {
    const t = k / 71;
    const a = t * voltas;
    const r = 20 * (1 - 0.8 * t);
    const grosso = 7.5 * (1 - 0.62 * t);
    // O olho da voluta sai para os lados.
    const meia = 7.5 + 12 * t;
    const ponto = (raio: number, x: number) =>
      new Vector3(x, centro.y + Math.sin(a) * raio, centro.z - Math.cos(a) * raio);
    return [ponto(r, -meia), ponto(r, meia), ponto(r - grosso, meia), ponto(r - grosso, -meia)];
  });
  return [caixa, peca(secoes)];
}

function cavalete(): BufferGeometry {
  const topo = (x: number) => zDaCorda(1, -CORDA_MM) + abaulado(xDaCorda(1, -CORDA_MM)) - abaulado(x) - 0.6;
  const base = zDoTampo(0, -CORDA_MM);
  const f = new Shape();
  f.moveTo(-21, base - 2);
  f.lineTo(-9, base - 1);
  f.quadraticCurveTo(0, base + 13, 9, base - 1);
  f.lineTo(21, base - 2);
  f.lineTo(20, base + 4);
  f.quadraticCurveTo(13, base + 9, 20, topo(20) - 4);
  for (let x = 20; x >= -20; x -= 4) f.lineTo(x, topo(x));
  f.lineTo(-20, topo(20) - 4);
  f.quadraticCurveTo(-13, base + 9, -20, base + 4);
  f.closePath();
  const coracao = new Path();
  coracao.absarc(0, base + 19, 3.4, 0, 2 * Math.PI, true);
  f.holes.push(coracao);
  const g = new ExtrudeGeometry(f, { depth: 3, bevelEnabled: false, curveSegments: 10 });
  // Desenhado em x e z: fica em pé, atravessado sob as cordas.
  g.rotateX(Math.PI / 2);
  g.translate(0, -CORDA_MM + 1.5, 0);
  return g;
}

export interface ModeloDoViolino {
  grupo: Group;
  /** Cabeça da cravelha de cada corda, de Sol a Mi. */
  cravelhas: Mesh[];
  liberar: () => void;
}

export function criarModelo(): ModeloDoViolino {
  const grupo = new Group();
  const tampoTextura = madeira("#a9480f", "#3f1503", false);
  const fundoTextura = madeira("#933a0c", "#380f02", true);
  const verniz = (map: CanvasTexture | null, cor = "#ffffff", vertexColors = false) =>
    new MeshStandardMaterial({ map, color: cor, roughness: 0.32, metalness: 0.05, vertexColors });
  const materiais = {
    tampo: verniz(tampoTextura, "#ffffff", true), fundo: verniz(fundoTextura, "#ffffff", true),
    lado: verniz(fundoTextura, "#d8b8a4"), braco: verniz(fundoTextura, "#f3c9a0"),
    ebano: new MeshStandardMaterial({ color: "#1b181f", roughness: 0.38 }),
    osso: new MeshStandardMaterial({ color: "#e8c98f", roughness: 0.7 }),
    vazio: new MeshStandardMaterial({ color: "#080304", roughness: 1 }),
  };
  const por = (g: BufferGeometry, m: MeshStandardMaterial) => {
    const malha = new Mesh(g, m);
    grupo.add(malha);
    return malha;
  };

  const n = FILEIRAS.length;
  const COLUNAS = 33;
  const tampo = grade(n, COLUNAS, (l, c) => {
    const { y, w } = FILEIRAS[l]!;
    const x = w * Math.sin(((c / (COLUNAS - 1)) * 2 - 1) * (Math.PI / 2));
    return new Vector3(x, y, zDoTampo(x, y, w));
  });
  const borda = (x: number, y: number) => {
    const falta = Math.min(larguraDoCorpo(y) - Math.abs(x), y - FUNDO_CORPO, TOPO_CORPO - y);
    // O filete escuro corre perto da borda.
    if (falta > 2.5 && falta < 5) return 0.25;
    return 0.5 + 0.5 * Math.min(1, Math.max(0, falta) / 34);
  };
  sombrear(tampo, borda);
  por(tampo, materiais.tampo);
  // O fundo é o tampo visto por trás: rodar meia volta mantém as faces para fora.
  const fundo = tampo.clone().rotateY(Math.PI);
  por(fundo, materiais.fundo);

  /** Faixa que contorna o corpo entre duas alturas, a uma distância da borda. */
  const faixa = (z0: number, z1: number, recuo: number) => {
    const volta = [...FILEIRAS.map(({ y, w }) => [Math.max(0, w - recuo), y] as const),
      ...[...FILEIRAS].reverse().map(({ y, w }) => [-Math.max(0, w - recuo), y] as const)];
    return grade(volta.length, 2, (l, c) => {
      const [x, y] = volta[l]!;
      const dentro = Math.min(TOPO_CORPO - recuo, Math.max(FUNDO_CORPO + recuo, y));
      return new Vector3(x, dentro, c ? z0 : z1);
    });
  };
  por(faixa(-15, 15, 3), materiais.lado);
  for (const s of [1, -1]) por(s > 0 ? faixa(14.5, BORDA_Z, 0) : faixa(-BORDA_Z, -14.5, 0), materiais.lado);
  // A sobra da borda, por baixo.
  for (const s of [1, -1] as const) {
    const aba = grade(n * 2, 2, (l, c) => {
      const f = FILEIRAS[l < n ? l : 2 * n - 1 - l]!;
      const w = Math.max(0, f.w - (c ? 3 : 0)) * (l < n ? 1 : -1);
      return new Vector3(w, f.y, s * 14.5);
    });
    por(aba, materiais.lado).material.side = 2;
  }
  por(efe(1), materiais.vazio).material.side = 2;
  por(efe(-1), materiais.vazio);
  const furo = new CylinderGeometry(1, 1, 0.6, 20).rotateX(Math.PI / 2);
  for (const lado of [1, -1])
    for (const [[x, y], raio] of [[EFE[0]!, 3], [EFE.at(-1)!, 4]] as const) {
      const f = por(furo, materiais.vazio);
      f.position.set(x * lado, y - CORDA_MM, zDoTampo(x, y - CORDA_MM) + 0.2);
      f.scale.set(raio, raio, 1);
    }

  // Espelho: por cima abaulado, por baixo reto.
  const espelho = (y: number) => {
    const w = meiaLarguraDoEspelho(y);
    const cima = Array.from({ length: 13 }, (_, k) => {
      const x = w * (1 - k / 6);
      return new Vector3(x, y, zDoEspelho(y) - abaulado(x));
    });
    const baixo = zDoEspelho(y) - abaulado(w) - 4;
    return [...cima, new Vector3(-w, y, baixo), new Vector3(w, y, baixo)].reverse();
  };
  por(peca([0, -90, -180, -ESPELHO_MM].map(espelho)), materiais.ebano);

  const braco = [[-1, 12], [-20, 13], [-70, 14], [-108, 15], [-122, 22], [-134, 44]].map(([y, fundura]) => {
    const w = meiaLarguraDoEspelho(y!) - 0.6;
    const cima = zDoEspelho(y!) - abaulado(w) - 3.6;
    return Array.from({ length: 16 }, (_, k) => {
      const a = (k / 15) * Math.PI;
      return new Vector3(-w * Math.cos(a), y!, cima - fundura! * Math.sin(a) ** 0.8);
    });
  });
  por(peca(braco), materiais.braco).material.side = 2;
  for (const g of voluta()) por(g, materiais.braco);

  // Pestana.
  por(peca([1.5, -1.5].map((y) => {
    const cima = Array.from({ length: 9 }, (_, k) => {
      const x = 12 * (1 - k / 4);
      return new Vector3(x, y, 10.3 - abaulado(x));
    });
    return [...cima, new Vector3(-12, y, 2), new Vector3(12, y, 2)].reverse();
  })), materiais.ebano).material.side = 2;

  // Boca da caixa, por onde as cordas chegam às cravelhas.
  const boca = [3, 20, 50, 80];
  por(grade(boca.length, 2, (l, c) => {
    const y = boca[l]!;
    return new Vector3((c ? 1 : -1) * (8 - y * 0.04), y, frenteDaCaixa(y) + 0.25);
  }), materiais.vazio).material.side = 2;
  const pino = new CylinderGeometry(2.2, 2.2, 14, 12).rotateZ(Math.PI / 2);
  for (let k = 0; k < 4; k++) {
    const { cravelha } = pontasDaCorda(k);
    const m = por(pino, materiais.ebano);
    m.position.set(0, cravelha.y, cravelha.z - 2);
    m.scale.x = 1 - cravelha.y / 250;
  }

  // Cravelhas: Sol e Ré à esquerda, Lá e Mi à direita.
  const haste = new CylinderGeometry(2.6, 3.6, 46, 14).rotateZ(Math.PI / 2);
  const cabeca = new SphereGeometry(1, 18, 12);
  const cravelhas = ([[-1, 14, -6], [-1, 52, -15], [1, 68, -20], [1, 34, -10]] as const).map(([lado, y, z]) => {
    const h = por(haste, materiais.ebano);
    h.position.set(lado * 14, y, z);
    if (lado < 0) h.rotation.y = Math.PI;
    const c = por(cabeca, materiais.ebano);
    c.position.set(lado * 41, y, z);
    c.scale.set(9, 7.5, 3.4);
    return c;
  });

  const cav = por(cavalete(), materiais.osso);
  cav.material.side = 2;
  // Estandarte, botão e queixeira.
  const zEstandarte = (y: number) => 52 - 20 * ((-384 - y) / 100);
  por(peca([[-384, 21], [-392, 22], [-430, 17], [-484, 10]].map(([y, w]) => {
    const z = zEstandarte(y!);
    const cima = Array.from({ length: 9 }, (_, k) => {
      const x = w! * (1 - k / 4);
      return new Vector3(x, y!, z - (x * x) / 60);
    });
    return [...cima, new Vector3(-w!, y!, z - 11), new Vector3(w!, y!, z - 11)].reverse();
  })), materiais.ebano).material.side = 2;
  const botao = por(cabeca, materiais.ebano);
  botao.position.set(0, FUNDO_CORPO - 3, 0);
  botao.scale.set(6, 8, 6);
  const queixeira = por(cabeca, materiais.ebano);
  queixeira.position.set(-54, -446, 38);
  queixeira.scale.set(42, 32, 7);
  queixeira.rotation.set(0.12, -0.12, 0.25);
  const pe = por(new CylinderGeometry(5, 5, 44, 12).rotateX(Math.PI / 2), materiais.ebano);
  pe.position.set(-50, FUNDO_CORPO + 14, 14);

  return {
    grupo, cravelhas,
    liberar: () => {
      grupo.traverse((o) => (o as Mesh).geometry?.dispose());
      Object.values(materiais).forEach((m) => m.dispose());
      tampoTextura.dispose();
      fundoTextura.dispose();
    },
  };
}

/** Superfície da frente da caixa das cravelhas, a mesma das seções da voluta. */
function frenteDaCaixa(y: number): number {
  const secoes = [[1, 6], [20, 4], [50, -4], [84, -18]] as const;
  const k = Math.max(1, secoes.findIndex(([ate]) => y <= ate));
  const [[y0, z0], [y1, z1]] = [secoes[k - 1]!, secoes[k]!];
  return z0 + ((z1 - z0) * (y - y0)) / (y1 - y0);
}

/** Do cavalete ao estandarte, e da pestana à cravelha. */
export function pontasDaCorda(corda: number): { cravelha: Vector3; estandarte: Vector3 } {
  const y = ([14, 52, 68, 34] as const)[corda]!;
  return {
    cravelha: new Vector3((corda - 1.5) * 3.4, y, frenteDaCaixa(y) + 2.6),
    estandarte: new Vector3((corda - 1.5) * 9, -390, 51 - ((corda - 1.5) * 9) ** 2 / 60),
  };
}

