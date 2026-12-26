/** Os cenários 3D. Cada um cabe em um raio de 1 unidade ou recebe a medida do lugar reservado. */

import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry,
  CylinderGeometry, DoubleSide, Group, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry,
  SRGBColorSpace, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, type Texture, TorusGeometry, TubeGeometry, Vector3,
} from "three";
import { brilho } from "../galaxia/textura";
import { CORDA_MM, xDaCorda, zDaCorda } from "../violino/medidas";
import { criarModelo, pontasDaCorda } from "../violino/modelo";
import { criarMaterialAr, criarMaterialPlaneta, criarMaterialSol, pintarPlaneta } from "./astros";
import { type Cenario, LUGARES_NA_VOLUTA, naVoluta } from "./cenario";

export interface Tempo { dt: number; s: number; calmo: boolean }
type De<T extends Cenario["tipo"]> = Extract<Cenario, { tipo: T }>;
export interface Objeto<C extends Cenario = Cenario> {
  grupo: Group;
  /** Largura e altura do lugar reservado, em unidades da cena. */
  atualizar(c: C, t: Tempo, w: number, h: number): void;
  liberar(): void;
}

const CORDAS = ["#3ddc84", "#4aa8ff", "#c07bff", "#ff9d3c"];
const aceso = (cor: string, forca = 1.7) => new MeshBasicMaterial({ color: new Color(cor).multiplyScalar(forca) });
export const ir = (de: number, para: number, ritmo: number, t: Tempo) =>
  (t.calmo ? para : de + (para - de) * (1 - Math.exp(-t.dt * ritmo)));

export function liberarTudo(raiz: Object3D) {
  raiz.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    for (const x of [m.material].flat()) {
      if (!x) continue;
      (x as unknown as { map?: Texture }).map?.dispose();
      x.dispose();
    }
  });
}

function halo(cor: string, tamanho: number, opacidade: number): Sprite {
  const s = new Sprite(new SpriteMaterial({
    map: brilho(), color: cor, transparent: true, opacity: opacidade, blending: AdditiveBlending, depthWrite: false,
  }));
  s.scale.setScalar(tamanho);
  return s;
}

/** Folha de enfeite: pautas e notas sem música nenhuma. */
function desenharFolha(): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = 512;
  tela.height = 680;
  const g = tela.getContext("2d")!;
  g.fillStyle = "#f6efdf";
  g.fillRect(0, 0, 512, 680);
  g.fillStyle = g.strokeStyle = "#1c1730";
  g.fillRect(150, 44, 212, 14);
  g.fillRect(200, 72, 112, 7);
  for (let l = 0; l < 6; l++) {
    const y = 128 + l * 90;
    g.lineWidth = 1.6;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.moveTo(40, y + k * 9);
      g.lineTo(472, y + k * 9);
      g.stroke();
    }
    for (let k = 0; k < 11; k++) {
      const [x, passo] = [78 + k * 37, ((k * 5 + l * 3) % 9) * 4.5];
      g.save();
      g.translate(x, y + 36 - passo);
      g.rotate(-0.35);
      g.beginPath();
      g.ellipse(0, 0, 7.5, 5.4, 0, 0, 7);
      g.fill();
      g.restore();
      const sobe = passo < 18 ? -1 : 1;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(x - sobe * 6.5, y + 36 - passo);
      g.lineTo(x - sobe * 6.5, y + 36 - passo + sobe * 32);
      g.stroke();
      if (k % 4 === 3) g.fillRect(x + 17, y, 1.8, 36);
    }
  }
  const t = new CanvasTexture(tela);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// --- Portal ---

export function criarPortal(leve: boolean): Objeto<De<"portal">> {
  const grupo = new Group();
  const corpo = new Group();
  grupo.add(corpo);
  const metal = new MeshStandardMaterial({ color: "#d99a45", metalness: 1, roughness: 0.24 });
  const escuro = new MeshStandardMaterial({ color: "#2b2438", metalness: 0.9, roughness: 0.38 });
  const lados = leve ? 72 : 160;
  corpo.add(new Mesh(new TorusGeometry(0.88, 0.05, 20, lados), metal), new Mesh(new TorusGeometry(0.79, 0.022, 14, lados), escuro));
  const fio = new Mesh(new TorusGeometry(0.762, 0.0065, 8, lados), aceso("#6ff5e4", 1.6));
  corpo.add(fio);
  const dentes = new Group();
  const [largo, fino] = [new BoxGeometry(0.05, 0.05, 0.15), new BoxGeometry(0.018, 0.028, 0.125)];
  for (let k = 0; k < 48; k++) {
    const m = new Mesh(k % 4 ? fino : largo, k % 4 ? metal : escuro);
    const a = (k / 48) * 2 * Math.PI;
    m.position.set(Math.cos(a) * 0.945, Math.sin(a) * 0.945, 0);
    m.rotation.z = a;
    dentes.add(m);
  }
  corpo.add(dentes);
  // Um arco por corda, girando cada um no seu passo.
  const arcos = CORDAS.map((cor, k) => {
    const m = new Mesh(new TorusGeometry(1.04 + k * 0.035, 0.0065, 6, 60, 1.1 - k * 0.15), aceso(cor, 1.5));
    m.position.z = -0.08 - k * 0.05;
    corpo.add(m);
    return m;
  });
  const redemoinho = new ShaderMaterial({
    uniforms: { tempo: { value: 0 }, forca: { value: 0.5 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: /* glsl */ `
uniform float tempo, forca; varying vec2 vUv;
void main() {
  float r = length(vUv), a = atan(vUv.y, vUv.x);
  float o = sin(a * 3. + 9. * log(r + .08) - tempo * 1.4) * .5 + .5, f = sin(a * 7. - 14. * log(r + .05) + tempo * .9) * .5 + .5;
  float l = pow(o, 3.) * .5 + pow(f, 6.) * .35;
  vec3 c = mix(vec3(.05, .55, .62), vec3(.16, .2, .75), r) * l * smoothstep(1., .72, r) * smoothstep(.0, .5, r);
  c += vec3(.1, .8, .75) * pow(r, 9.) * .5 * step(r, 1.);
  gl_FragColor = vec4(c * forca, 1.);
}`,
  });
  const disco = new Mesh(new CircleGeometry(0.76, 64), redemoinho);
  disco.position.z = -0.1;
  corpo.add(disco);

  const textura = desenharFolha();
  const papel = new PlaneGeometry(0.62, 0.82, 16, 20);
  const p = papel.getAttribute("position");
  for (let k = 0; k < p.count; k++) p.setZ(k, 0.05 * Math.cos(p.getX(k) * 5) + 0.035 * Math.sin(p.getY(k) * 4));
  papel.computeVertexNormals();
  const folhas = Array.from({ length: 5 }, () => {
    const m = new Mesh(papel, new ShaderMaterial({
      uniforms: { mapa: { value: textura }, linha: { value: 0.5 }, forca: { value: 0 }, lida: { value: 1 } },
      side: DoubleSide, transparent: true,
      vertexShader: "varying vec2 vUv; varying vec3 vN; void main() { vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: /* glsl */ `
uniform sampler2D mapa; uniform float linha, forca, lida; varying vec2 vUv; varying vec3 vN;
void main() {
  vec3 c = texture2D(mapa, vUv).rgb; float luz = .5 + .55 * abs(dot(normalize(vN), normalize(vec3(-.4, .5, .75))));
  float d = vUv.y - linha, faixa = exp(-d * d * 1600.), rastro = exp(-max(d, 0.) * 7.) * step(0., d);
  float tinta = 1. - smoothstep(.2, .7, c.r);
  // O que a luz já leu brilha: a tinta vira neon por um instante.
  vec3 r = c * luz * .8 + vec3(.15, 1., .9) * (faixa * 1.1 + rastro * (.12 + tinta * 1.3)) * lida;
  gl_FragColor = vec4(r, forca);
  #include <colorspace_fragment>
}`,
    }));
    corpo.add(m);
    return m;
  });
  const faixa = new Mesh(new BoxGeometry(0.98, 0.006, 0.006), aceso("#7dfff0", 2.2));
  const clarao = halo("#3ff0dc", 1, 0.45);
  clarao.scale.set(1.5, 0.22, 1);
  corpo.add(faixa, clarao);

  let [fase, ritmo] = [0, 1];
  return {
    grupo,
    atualizar(c, t, w, h) {
      grupo.scale.setScalar(Math.min(w, h) / 2.36);
      ritmo = ir(ritmo, c.lendo ? 4 : 1, 3, t);
      if (!t.calmo) fase += t.dt * ritmo;
      corpo.rotation.set(0.1 + 0.05 * Math.sin(t.s * 0.5), -0.34 + 0.13 * Math.sin(t.s * 0.37), 0);
      dentes.rotation.z = fase * 0.12;
      arcos.forEach((a, k) => { a.rotation.z = fase * (0.35 + k * 0.13) * (k % 2 ? -1 : 1) + k * 1.6; });
      redemoinho.uniforms.tempo!.value = fase;
      redemoinho.uniforms.forca!.value = ir(redemoinho.uniforms.forca!.value, c.lendo ? 1.5 : 0.75, 3, t);
      const y = t.calmo ? 0.1 : Math.sin(fase * 1.1) * 0.44;
      faixa.position.set(0, y, 0.2);
      clarao.position.set(0, y, 0.21);
      const quantas = Math.max(1, Math.min(folhas.length, c.folhas));
      folhas.forEach((f, k) => {
        const u = f.material.uniforms;
        u.forca!.value = ir(u.forca!.value, k < quantas ? 1 : 0, 4, t);
        f.visible = u.forca!.value > 0.01;
        const abre = k - (quantas - 1) / 2;
        f.position.set(ir(f.position.x, abre * 0.13, 5, t), Math.sin(t.s * 0.9 + k) * 0.02, ir(f.position.z, k < quantas ? 0.12 - k * 0.07 : 1.6, 4, t));
        f.rotation.set(0.03 * Math.sin(t.s * 0.7 + k), 0.12 * Math.sin(t.s * 0.6 + k * 0.8), ir(f.rotation.z, -abre * 0.13, 5, t));
        u.linha!.value = (y + 0.41) / 0.82;
        u.lida!.value = k === 0 ? 1 : 0.4;
      });
    },
    liberar() {
      textura.dispose();
      liberarTudo(grupo);
    },
  };
}

// --- Oficina ---

const PULSOS = 12;

function sinal(texto: string): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 128;
  const g = tela.getContext("2d")!;
  g.font = '700 104px "Segoe UI Symbol", "Segoe UI", sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.fillText(texto, 64, 68);
  return new CanvasTexture(tela);
}

/** Violino completo, com cordas, em pé e com o meio na origem; 1 unidade é metade da altura. */
export function criarViolino() {
  const modelo = criarModelo();
  const corpo = new Group();
  corpo.add(modelo.grupo);
  const acos = CORDAS.map(() => new MeshStandardMaterial({ color: "#e8e4da", metalness: 0.85, roughness: 0.25 }));
  const cilindro = new CylinderGeometry(1, 1, 1, 6, 1, true);
  for (let k = 0; k < 4; k++) {
    const { cravelha, estandarte } = pontasDaCorda(k);
    const [topo, base] = [0, -CORDA_MM].map((y) => new Vector3(xDaCorda(k, y), y, zDaCorda(k, y))) as [Vector3, Vector3];
    for (const [a, b] of [[cravelha, topo], [topo, base], [base, estandarte]] as const) {
      const m = new Mesh(cilindro, acos[k]);
      const d = b.clone().sub(a);
      m.position.copy(a).lerp(b, 0.5);
      m.scale.set(0.55, d.length(), 0.55);
      m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      corpo.add(m);
    }
  }
  corpo.position.y = 191;
  const grupo = new Group();
  grupo.add(corpo);
  grupo.scale.setScalar(1 / 300);
  return {
    /** `corpo` está em milímetros, como medidas.ts. */
    grupo, corpo, acos, cravelhas: modelo.cravelhas,
    liberar() {
      cilindro.dispose();
      for (const a of acos) a.dispose();
      modelo.liberar();
    },
  };
}

export function criarOficina(leve: boolean): Objeto<De<"oficina">> {
  const grupo = new Group();
  const violino = criarViolino();
  const suporte = new Group();
  suporte.add(violino.grupo);
  suporte.scale.setScalar(0.92);
  suporte.rotation.z = -0.2;
  grupo.add(suporte);

  // A pauta é uma fita de cinco linhas que dá a volta no violino.
  const fita = new Group();
  fita.rotation.set(0.16, 0, 0.2);
  grupo.add(fita);
  const volta = (t: number, linha: number) => new Vector3(Math.cos(t) * 1.02,
    (linha - 2) * 0.062 + 0.16 * Math.sin(t * 2) - 0.05, Math.sin(t) * 0.86);
  const linhas = new MeshBasicMaterial();
  for (let l = 0; l < 5; l++) {
    const curva = new CatmullRomCurve3(Array.from({ length: 48 }, (_, k) => volta((k / 48) * 2 * Math.PI, l)), true);
    fita.add(new Mesh(new TubeGeometry(curva, leve ? 120 : 240, 0.0042, 6, true), linhas));
  }
  const cabeca = new SphereGeometry(0.043, 18, 12);
  cabeca.scale(1.25, 0.86, 0.7);
  cabeca.rotateZ(0.35);
  const haste = new CylinderGeometry(0.006, 0.006, 0.24, 6);
  haste.translate(0.045, 0.12, 0);
  const ouro = new MeshStandardMaterial({ color: "#ffc65c", metalness: 0.6, roughness: 0.25, emissive: "#ff9a2e", emissiveIntensity: 0.5 });
  const notas = Array.from({ length: 14 }, (_, k) => {
    const n = new Group();
    n.add(new Mesh(cabeca, ouro), new Mesh(haste, ouro));
    fita.add(n);
    return { n, onde: (k / 14) * 2 * Math.PI, linha: ((k * 5) % 9) / 2 };
  });

  // Um ponto por pulso do compasso; acendem no andamento escolhido.
  const roda = new Group();
  roda.position.y = -1.02;
  grupo.add(roda);
  const bola = new SphereGeometry(0.05, 18, 12);
  const pulsos = Array.from({ length: PULSOS }, () => {
    const g = new Group();
    const m = new Mesh(bola, new MeshBasicMaterial());
    const luz = halo("#ffb45c", 0.34, 0);
    g.add(m, luz);
    roda.add(g);
    return { g, m, luz, aceso: 0 };
  });
  const [sustenido, bemol] = [sinal("♯"), sinal("♭")];
  const sinais = Array.from({ length: 7 }, () => {
    const s = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0, map: sustenido }));
    s.scale.setScalar(0.2);
    grupo.add(s);
    return s;
  });
  const cor = new Color();
  let [compasso, giro] = [0, -0.5];
  return {
    grupo,
    atualizar(c, t, w, h) {
      grupo.scale.setScalar(Math.min(w / 2.3, h / 2.42));
      if (!t.calmo) {
        compasso += (t.dt * c.bpm) / 60;
        giro += t.dt * 0.28;
      }
      suporte.rotation.y = t.calmo ? -0.5 : giro;
      suporte.position.y = 0.03 * Math.sin(t.s * 0.8);
      cor.setHSL(c.matiz, 0.9, 0.66);
      linhas.color.copy(cor).multiplyScalar(1.25);
      for (const x of notas) {
        const a = x.onde + t.s * 0.16;
        x.n.position.copy(volta(a, x.linha));
        x.n.rotation.y = -a + Math.PI / 2;
      }
      const agora = Math.floor(compasso) % c.tempos;
      pulsos.forEach((p, k) => {
        p.g.visible = k < c.tempos;
        const a = (k / c.tempos) * 2 * Math.PI + Math.PI / 2;
        p.g.position.set(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5);
        p.aceso = !t.calmo && k === agora ? 1 - (compasso % 1) * 0.75 : ir(p.aceso, 0, 6, t);
        p.m.material.color.set(k ? "#8f7bd8" : "#ff9d3c").multiplyScalar(0.55 + 1.6 * p.aceso);
        p.g.scale.setScalar(1 + 0.6 * p.aceso);
        p.luz.material.opacity = 0.8 * p.aceso;
      });
      sinais.forEach((s, k) => {
        const n = Math.abs(c.quintas);
        s.material.map = c.quintas < 0 ? bemol : sustenido;
        s.material.color.copy(cor);
        s.material.opacity = ir(s.material.opacity, k < n ? 1 : 0, 5, t);
        const x = (k - (n - 1) / 2) * 0.17;
        s.position.set(ir(s.position.x, x, 5, t), 1.04 - x * x * 0.5 + 0.02 * Math.sin(t.s * 1.4 + k), 0.4);
      });
    },
    liberar() {
      violino.liberar();
      sustenido.dispose();
      bemol.dispose();
      liberarTudo(grupo);
    },
  };
}

// --- Cravelhas ---

/** Altura, em milímetros, que cabe no lugar reservado, e o ponto que fica no centro dele. */
const [VISTA_MM, CENTRO_MM] = [250, 5];

export function criarCravelhas(leve: boolean): Objeto<De<"cravelhas">> {
  const grupo = new Group();
  const violino = criarViolino();
  const { corpo } = violino;
  violino.grupo.scale.setScalar(1);
  corpo.position.y = -CENTRO_MM;
  grupo.add(violino.grupo);

  // Corda soando: um fio que balança e o vulto que o olho vê em volta dele.
  const vibrantes = CORDAS.map((cor, k) => {
    const material = (fio: boolean) => new ShaderMaterial({
      uniforms: { fase: { value: 0 }, folga: { value: 0 }, cor: { value: new Color(cor) }, luz: { value: 0 } },
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: /* glsl */ `
uniform float fase, folga; varying float vLado;
void main() {
  vec3 p = position; float v = sin(3.14159 * uv.y); vLado = uv.x * 2. - 1.;
  ${fio ? "p.x += folga * v * sin(fase);" : "p.x = vLado * (folga * v + .5);"}
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`,
      fragmentShader: `uniform vec3 cor; uniform float luz; varying float vLado;
void main() { gl_FragColor = vec4(cor * luz * ${fio ? "1.8" : "(.25 + .5 * vLado * vLado)"}, 1.); }`,
    });
    const [topo, base] = [0, -CORDA_MM].map((y) => new Vector3(xDaCorda(k, y), y, zDaCorda(k, y))) as [Vector3, Vector3];
    const d = base.clone().sub(topo);
    const eixo = new Group();
    eixo.position.copy(topo).lerp(base, 0.5);
    eixo.position.z += 0.8;
    eixo.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), d.clone().normalize());
    const fio = new Mesh(new CylinderGeometry(0.55, 0.55, d.length(), 6, 64, true), material(true));
    const vulto = new Mesh(new PlaneGeometry(1, d.length(), 2, 64), material(false));
    eixo.add(vulto, fio);
    corpo.add(eixo);
    return { eixo, mats: [fio.material, vulto.material], forca: 0, ouro: 0, cor: new Color(cor) };
  });

  // Seta em volta da cravelha, no sentido de girar.
  const seta = new Group();
  const curva = new Group();
  const volta = 1.35 * Math.PI;
  const corSeta = new MeshBasicMaterial({ transparent: true });
  const arco = new Mesh(new TorusGeometry(17, 1.1, 10, leve ? 40 : 80, volta), corSeta);
  const bico = new Mesh(new ConeGeometry(3.8, 9, 20), corSeta);
  bico.position.set(Math.cos(volta) * 17, Math.sin(volta) * 17, 0);
  bico.rotation.z = volta;
  curva.add(arco, bico);
  // Deitada no eixo da cravelha: assim ela gira de trás para a frente por cima, que é soltar.
  curva.rotation.y = Math.PI / 2;
  seta.add(curva);
  corpo.add(seta);
  const luz = halo("#ffffff", 70, 0);
  corpo.add(luz);
  const ouro = new Color("#ffc65c");
  const branco = new Color("#e8e4da");
  let [vira, fase, visivel] = [0, 0, 0];
  let anterior = { corda: 0, girar: 1 };
  return {
    grupo,
    atualizar(c, t, w, h) {
      grupo.scale.setScalar(Math.min(h / VISTA_MM, w / 130));
      // Mostra de lado a cravelha da vez.
      const lado = c.corda === null ? 0 : c.corda < 2 ? 1 : -1;
      vira = ir(vira, lado * 0.62, 2.6, t);
      grupo.rotation.set(0.1 + 0.02 * Math.sin(t.s * 0.6), vira + 0.06 * Math.sin(t.s * 0.45), 0.03 * Math.sin(t.s * 0.37));
      if (!t.calmo) fase += t.dt * 46;
      vibrantes.forEach((v, k) => {
        const afinada = c.afinadas.includes(k);
        v.forca = ir(v.forca, c.corda === k ? c.som : 0, c.corda === k && c.som > v.forca ? 18 : 5, t);
        v.ouro = ir(v.ouro, afinada ? 1 : 0, 4, t);
        v.eixo.visible = v.forca > 0.01;
        for (const m of v.mats) {
          m.uniforms.fase!.value = fase;
          m.uniforms.folga!.value = t.calmo ? 0 : 3.4 * v.forca;
          m.uniforms.luz!.value = Math.min(1, v.forca * 1.6);
          (m.uniforms.cor!.value as Color).copy(v.cor).lerp(ouro, v.ouro);
        }
        const aco = violino.acos[k]!;
        aco.color.copy(branco).lerp(v.cor, c.corda === k ? 0.8 : 0.3).lerp(ouro, v.ouro);
        aco.emissive.copy(v.cor).lerp(ouro, v.ouro);
        aco.emissiveIntensity = Math.max(c.corda === k ? 0.7 : 0.12, v.ouro * 0.9);
      });
      const girando = c.corda !== null && c.girar !== 0;
      visivel = ir(visivel, girando ? 1 : 0, 6, t);
      if (girando) anterior = { corda: c.corda!, girar: c.girar };
      const cravelha = violino.cravelhas[c.corda ?? anterior.corda]!;
      const daSeta = violino.cravelhas[anterior.corda]!;
      if (girando && !t.calmo) {
        // Negativo leva o alto da cravelha para longe de quem olha: aperta.
        cravelha.rotation.x -= t.dt * 0.9 * c.girar;
        seta.rotation.x -= t.dt * 1.7 * c.girar;
      }
      seta.visible = visivel > 0.02;
      seta.position.copy(daSeta.position);
      seta.scale.set(1, 1, anterior.girar > 0 ? -1 : 1).multiplyScalar(0.7 + 0.3 * visivel);
      corSeta.color.copy(vibrantes[anterior.corda]!.cor).multiplyScalar(1.7);
      corSeta.opacity = visivel;
      luz.position.copy(cravelha.position);
      luz.material.color.copy(vibrantes[c.corda ?? anterior.corda]!.cor);
      luz.material.opacity = ir(luz.material.opacity, c.corda === null ? 0 : 0.55, 4, t);
      if (c.corda !== null && c.afinadas.includes(c.corda)) luz.material.color.copy(ouro);
    },
    liberar() {
      violino.liberar();
      liberarTudo(grupo);
    },
  };
}

// --- Cristais ---

function materialCristal() {
  return new ShaderMaterial({
    uniforms: { cor: { value: new Color() }, forca: { value: 1 }, chao: { value: 0 }, some: { value: 1e6 } }, transparent: true, side: DoubleSide, depthWrite: false,
    vertexShader: "varying vec3 vOlho; varying float vAlto; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); vOlho = -p.xyz; vAlto = (modelMatrix * vec4(position, 1.)).y; gl_Position = projectionMatrix * p; }",
    fragmentShader: /* glsl */ `
uniform vec3 cor; uniform float forca, chao, some; varying vec3 vOlho; varying float vAlto;
void main() {
  // Uma normal por face: é o corte do cristal.
  vec3 N = normalize(cross(dFdx(vOlho), dFdy(vOlho))), V = normalize(vOlho); if (dot(N, V) < 0.) N = -N;
  float beira = pow(1. - abs(dot(N, V)), 1.6), a = max(dot(N, normalize(vec3(-.6, .5, .6))), 0.), b = max(dot(N, normalize(vec3(.9, .1, .3))), 0.);
  float reflexo = pow(max(dot(reflect(-normalize(vec3(-.5, .7, .55)), N), V), 0.), 14.);
  vec3 c = cor * (.05 + .95 * a * a * a + .28 * b * b) + cor * beira * .55 + mix(cor, vec3(1.), .5) * reflexo * .7;
  float longe = abs(vAlto - chao);
  c *= .5 + 1.1 * smoothstep(0., 4.5, longe);
  // Vidro: de frente deixa ver o núcleo aceso; nas bordas, fecha.
  gl_FragColor = vec4(c * 1.35, forca * (.5 + .5 * beira) * clamp(1. - longe / some, 0., 1.));
  #include <colorspace_fragment>
}`,
  });
}

/** Prisma de seis faces; `esticar` muda a altura sem deformar a ponta. */
function criarPrisma(material: Material) {
  const grupo = new Group();
  const corpo = new Mesh(new CylinderGeometry(1, 0.8, 1, 6), material);
  const ponta = new Mesh(new ConeGeometry(1, 1, 6), material);
  grupo.add(corpo, ponta);
  const esticar = (altura: number, raio: number) => {
    const bico = Math.max(0.001, Math.min(altura * 0.6, raio * 1.9));
    const reto = Math.max(0.001, altura - bico);
    grupo.scale.set(raio, 1, raio);
    corpo.scale.y = reto;
    corpo.position.y = reto / 2;
    ponta.scale.y = bico;
    ponta.position.y = reto + bico / 2;
  };
  return { grupo, esticar };
}

export function criarCristais(): Objeto<De<"cristais">> {
  const grupo = new Group();
  const dias = Array.from({ length: 7 }, (_, k) => {
    const hoje = k === 6;
    const cor = hoje ? "#ffc65c" : `#${new Color().setHSL(0.44 + k * 0.022, 0.85, 0.6).getHexString()}`;
    const g = new Group();
    const material = materialCristal();
    (material.uniforms.cor!.value as Color).set(cor);
    const espelho = materialCristal();
    (espelho.uniforms.cor!.value as Color).set(cor);
    espelho.uniforms.forca!.value = 0.32;
    // Um cristal alto e dois brotos inclinados, com o reflexo no chão.
    const pecas = [material, espelho].flatMap((m, reflexo) => [[0, 0, 1, 0], [-0.62, 0.32, 0.42, 0.34], [0.58, 0.4, 0.55, -0.27]].map(([x, z, porte, vira]) => {
      const p = criarPrisma(m);
      const eixo = new Group();
      eixo.add(p.grupo);
      eixo.scale.y = reflexo ? -1 : 1;
      g.add(eixo);
      return { p, x: x!, z: z!, porte: porte!, vira: vira! };
    }));
    const nucleo = criarPrisma(aceso(cor, hoje ? 1.5 : 1.15));
    g.add(nucleo.grupo);
    const base = new Mesh(new CylinderGeometry(1, 1.12, 0.12, 6), new MeshStandardMaterial({ color: "#1b2040", metalness: 0.8, roughness: 0.35 }));
    const aro = new Mesh(new TorusGeometry(1.12, 0.022, 6, 6), aceso(cor, 1.4));
    aro.rotation.set(Math.PI / 2, 0, Math.PI / 6);
    const luz = halo(cor, 1, 0);
    g.add(base, aro, luz);
    grupo.add(g);
    return { g, pecas, nucleo, base, aro, luz, altura: 0, material, espelho };
  });
  return {
    grupo,
    atualizar(c, t, w, h) {
      const passo = w / 7;
      const raio = Math.min(passo * 0.22, h * 0.1);
      const chao = -h / 2 + raio * 1.9;
      const cabe = h - raio * 3.2;
      grupo.rotation.x = 0.08;
      dias.forEach((d, k) => {
        const valor = c.dias[k] ?? 0;
        // Nascem um a um. Dia treinado nunca some de tão baixo; dia sem treino não tem cristal.
        d.altura = ir(d.altura, valor ? raio * 1.6 + (cabe - raio * 1.6) * valor : 0, 1.6 + k * 0.25, t);
        d.g.position.set((k - 3) * passo, chao, 0);
        d.g.rotation.y = 0.35 + k * 0.5 + (t.calmo ? 0 : 0.35 * Math.sin(t.s * 0.3 + k));
        // O reflexo se apaga logo abaixo do chão.
        d.material.uniforms.chao!.value = d.espelho.uniforms.chao!.value = grupo.position.y + chao;
        d.espelho.uniforms.some!.value = raio * 2.6;
        const nasceu = d.altura > raio * 0.1;
        for (const { p, x, z, porte, vira } of d.pecas) {
          p.grupo.visible = nasceu;
          p.grupo.position.set(x * raio, 0, z * raio);
          p.grupo.rotation.z = vira;
          if (porte === 1) p.esticar(d.altura, raio * 0.78);
          else p.esticar(Math.min(d.altura * porte, raio * 5 * porte), raio * 0.42);
        }
        d.nucleo.grupo.visible = nasceu;
        d.nucleo.esticar(d.altura * 0.84, raio * 0.3);
        d.base.scale.setScalar(raio * 1.15);
        d.base.position.y = -raio * 0.07;
        d.aro.scale.setScalar(raio * 1.15);
        d.aro.material.color.set(valor ? (k === 6 ? "#ffc65c" : "#5cf0c8") : "#4a5490").multiplyScalar(valor ? 1.5 : 0.7);
        d.luz.position.y = d.altura * 0.45;
        d.luz.scale.set(raio * 6, Math.max(0.01, d.altura * 1.5), 1);
        d.luz.material.opacity = nasceu ? 0.3 + (t.calmo ? 0 : 0.06 * Math.sin(t.s * 1.3 + k)) : 0;
      });
    },
    liberar: () => liberarTudo(grupo),
  };
}

// --- Voluta dos níveis ---

export function criarVoluta(leve: boolean): Objeto<De<"voluta">> {
  const grupo = new Group();
  const pontos = Array.from({ length: 90 }, (_, k) => {
    const { x, y } = naVoluta(k / 89);
    return new Vector3(x, y, 0);
  });
  const curva = new CatmullRomCurve3(pontos);
  const partes = leve ? 220 : 420;
  // Madeira escura por baixo, filete dourado nas bordas e, por cima, a luz do que já foi percorrido.
  const madeira = new Mesh(new TubeGeometry(curva, partes, 0.052, 14),
    new MeshStandardMaterial({ color: "#6b2a10", metalness: 0.25, roughness: 0.32 }));
  madeira.position.z = -0.07;
  const filete = new Mesh(new TubeGeometry(curva, partes, 0.02, 10),
    new MeshStandardMaterial({ color: "#7a4d24", metalness: 0.9, roughness: 0.4 }));
  filete.position.z = -0.022;
  const luz = new Mesh(new TubeGeometry(curva, partes, 0.011, 8), aceso("#ffd27a", 1.8));
  grupo.add(madeira, filete, luz);
  const [apagada, acesa] = [new Color("#2a3170"), new Color("#ffb042")];
  const esferas = LUGARES_NA_VOLUTA.map(({ x, y }) => {
    const g = new Group();
    g.position.set(x, y, 0.05);
    const bola = new Mesh(new SphereGeometry(0.105, leve ? 32 : 48, leve ? 24 : 36),
      new MeshStandardMaterial({ color: "#2a3170", metalness: 0.35, roughness: 0.25, emissive: "#000000" }));
    const aro = new Mesh(new TorusGeometry(0.142, 0.0075, 8, 60), aceso("#ffe3ab", 1.6));
    const brilhoDela = halo("#ffb95c", 0.6, 0);
    g.add(brilhoDela, bola, aro);
    grupo.add(g);
    return { g, bola, aro, brilhoDela, valor: 0 };
  });
  let percorrido = 0;
  return {
    grupo,
    atualizar(c, t, w, h) {
      grupo.scale.setScalar(Math.min(w, h) / 2);
      // Balança pouco: os números, que são texto da página, precisam continuar em cima das esferas.
      grupo.rotation.set(t.calmo ? 0 : 0.05 * Math.sin(t.s * 0.5), t.calmo ? 0 : 0.07 * Math.sin(t.s * 0.37), 0);
      percorrido = ir(percorrido, Math.min(1, (c.atual + (c.niveis[c.atual] ?? 0)) / 9), 1.4, t);
      const total = luz.geometry.index!.count;
      luz.geometry.setDrawRange(0, Math.floor((total / 3) * percorrido) * 3);
      esferas.forEach((e, k) => {
        const aqui = k === c.atual;
        e.valor = ir(e.valor, c.niveis[k] ?? 0, 2, t);
        const pulsa = t.calmo ? 0.5 : 0.5 + 0.5 * Math.sin(t.s * 2.2);
        const m = e.bola.material;
        m.color.copy(apagada).lerp(acesa, e.valor);
        m.emissive.copy(acesa).multiplyScalar(0.55 * e.valor + (aqui ? 0.12 + 0.12 * pulsa : 0));
        e.g.scale.setScalar(aqui ? 1.18 : 1);
        e.aro.visible = aqui;
        if (!t.calmo) e.aro.rotation.set(0.5 * Math.sin(t.s * 0.9), 0.5 * Math.cos(t.s * 0.7), 0);
        e.brilhoDela.material.opacity = 0.55 * e.valor + (aqui ? 0.25 + 0.2 * pulsa : 0);
      });
    },
    liberar: () => liberarTudo(grupo),
  };
}

// --- Planeta e estrela ---

export const RAIO_PLANETA = 100;
const ESCALA_AR = 1.055;

export interface ObjetoPlaneta extends Objeto<De<"planeta">> { id: number }

export function criarPlanetaDaMusica(c: De<"planeta">, leve: boolean): ObjetoPlaneta {
  const grupo = new Group();
  const inclinado = new Group();
  const geometria = new SphereGeometry(RAIO_PLANETA, leve ? 96 : 192, leve ? 64 : 128);
  const material = criarMaterialPlaneta(c.id, c.matiz, { detalhe: leve ? 5 : 7 });
  const corpo = new Mesh(geometria, material);
  const ar = new Mesh(geometria, criarMaterialAr(c.matiz, ESCALA_AR));
  ar.scale.setScalar(ESCALA_AR);
  inclinado.add(corpo);
  const lua = new Mesh(new SphereGeometry(RAIO_PLANETA * 0.13, 48, 32), criarMaterialPlaneta(c.id * 2 + 1, c.matiz + 0.45, { detalhe: 5 }));
  grupo.add(inclinado, ar, lua);
  let [volta, orbita, matiz, avanco, deitado, rolou] = [c.id * 1.3, 2.5, c.matiz, 0, 0, 0];
  return {
    grupo, id: c.id,
    atualizar(novo, t) {
      if (novo.matiz !== matiz) {
        matiz = novo.matiz;
        pintarPlaneta(material, matiz);
        (ar.material.uniforms.cor!.value as Color).setHSL(matiz, 0.95, 0.66, SRGBColorSpace);
      }
      avanco = ir(avanco, novo.pouso ? (novo.andando ? 0.05 : 0.006) : 0, 2, t);
      if (!t.calmo) {
        rolou += t.dt * avanco;
        volta += t.dt * (novo.pouso ? 0 : 0.022);
        orbita += t.dt * 0.05;
        material.uniforms.tempo!.value += t.dt;
      }
      // No pouso o planeta deita: o chão é o equador, e não o polo gelado.
      deitado = ir(deitado, novo.pouso ? 1.35 : 0, 2.2, t);
      inclinado.rotation.x = deitado + rolou;
      corpo.rotation.set(0, volta, 0.35);
      material.uniforms.escuro!.value = ir(material.uniforms.escuro!.value, novo.pouso ? 0.27 : 0.92, 2.5, t);
      ar.material.uniforms.forca!.value = ir(ar.material.uniforms.forca!.value, novo.pouso ? 1.05 : 0.9, 2, t);
      lua.visible = !novo.pouso;
      lua.position.set(Math.cos(orbita) * RAIO_PLANETA * 1.7, Math.sin(orbita) * 34 - 26, Math.sin(orbita) * RAIO_PLANETA * 1.5);
      lua.rotation.y = orbita;
    },
    liberar: () => liberarTudo(grupo),
  };
}

export function criarEstrela(): Objeto<De<"estrela">> {
  const grupo = new Group();
  const sol = new Mesh(new SphereGeometry(1, 64, 48), criarMaterialSol(5));
  const [perto, longe] = [halo("#ffc66a", 5, 0), halo("#ff8a3c", 13, 0)];
  grupo.add(longe, perto, sol);
  const [fria, quente] = [new Color("#3a4a9c"), new Color("#ff7a18")];
  const [clara, dourada] = [new Color("#a9b8ff"), new Color("#fff0bd")];
  let luz = 0.1;
  return {
    grupo,
    atualizar(c, t, w, h) {
      grupo.scale.setScalar(Math.min(w, h) / 2);
      luz = ir(luz, c.acesa ? 1 : 0.12 + 0.55 * c.brilho, 2.2, t);
      const u = sol.material.uniforms;
      if (!t.calmo) u.tempo!.value += t.dt;
      u.luz!.value = 0.22 + 0.72 * luz;
      (u.fria!.value as Color).copy(fria).lerp(quente, luz);
      (u.quente!.value as Color).copy(clara).lerp(dourada, luz);
      const pulsa = t.calmo ? 1 : 1 + 0.04 * Math.sin(t.s * 1.7) + 0.02 * Math.sin(t.s * 4.3);
      for (const [s, forca, porte] of [[perto, 0.75, 4.4], [longe, 0.4, 12]] as const) {
        s.material.opacity = forca * (0.25 + 0.75 * luz);
        s.material.color.copy(fria).lerp(s === perto ? dourada : quente, luz);
        s.scale.setScalar(porte * pulsa * (0.75 + 0.35 * luz));
      }
      if (!t.calmo) sol.rotation.y += t.dt * 0.05;
    },
    liberar: () => liberarTudo(grupo),
  };
}

