/** Céu com volume: nebulosa em três profundidades e estrelas que a câmera atravessa. */

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, LineSegments, Mesh, MirroredRepeatWrapping,
  OneFactor, OrthographicCamera, PlaneGeometry, Points, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { RUIDO } from "./astros";

const PROFUNDIDADE = 140;
const TELA = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2., 1., 1.); }`;

/** Fundo, duas nuvens e os filamentos de cada tela. */
export interface Clima { fundo: Color; a: Color; b: Color; fio: Color }

export function criarClima(fundo: string, a: string, b: string, fio: string): Clima {
  return { fundo: new Color(fundo), a: new Color(a), b: new Color(b), fio: new Color(fio) };
}

/**
 * A nebulosa é calculada uma vez, em cinza, e colorida na hora: mudar de clima não custa nada.
 * Em duas passadas: um programa só, com tudo, fazia a placa levar segundos para prepará-lo.
 */
function assarNebulosa(render: WebGLRenderer, leve: boolean): WebGLRenderTarget {
  const lado = leve ? 512 : 1024;
  const [base, alvo] = [0, 1].map(() => {
    const t = new WebGLRenderTarget(lado, lado, { depthBuffer: false });
    t.texture.wrapS = t.texture.wrapT = MirroredRepeatWrapping;
    return t;
  }) as [WebGLRenderTarget, WebGLRenderTarget];
  const comum = { vertexShader: TELA, depthTest: false, depthWrite: false };
  const nuvens = new ShaderMaterial({
    ...comum, defines: { OITAVAS: leve ? 5 : 7 }, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor,
    uniforms: { onde: { value: 0 }, canal: { value: new Vector4() } },
    fragmentShader: `varying vec2 vUv; uniform float onde; uniform vec4 canal; ${RUIDO}
void main() { gl_FragColor = canal * nuvem(vec3(vUv * 3.4, onde)); }`,
  });
  const dobras = new ShaderMaterial({
    ...comum, uniforms: { mapa: { value: base.texture } },
    fragmentShader: /* glsl */ `
varying vec2 vUv; uniform sampler2D mapa;
float dobra(vec2 p) {
  vec2 q = texture2D(mapa, p).rg - .5, r = texture2D(mapa, p + q * 1.1 + .13).ba - .5;
  return texture2D(mapa, p * .9 + r * 1.3 + .37).r;
}
void main() {
  float f = 1. - abs(2. * dobra(vUv * 1.1 + 1.63) - 1.);
  gl_FragColor = vec4(smoothstep(.34, .76, dobra(vUv)), smoothstep(.36, .78, dobra(vUv + .71)), pow(f, 5.), smoothstep(.3, .62, texture2D(mapa, vUv * .7 + .2).b));
}`,
  });
  const quadro = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(1, 1), nuvens);
  quadro.frustumCulled = false;
  const cena = new Scene();
  cena.add(quadro);
  const camera = new OrthographicCamera();
  const automatico = render.autoClear;
  render.autoClear = false;
  render.setRenderTarget(base);
  render.setClearColor("#000000", 0);
  render.clear();
  for (let k = 0; k < 4; k++) {
    nuvens.uniforms.onde!.value = 3 + k * 17.3;
    (nuvens.uniforms.canal!.value as Vector4).set(+(k === 0), +(k === 1), +(k === 2), +(k === 3));
    render.render(cena, camera);
  }
  quadro.material = dobras;
  render.setRenderTarget(alvo);
  render.render(cena, camera);
  render.setRenderTarget(null);
  render.autoClear = automatico;
  quadro.geometry.dispose();
  nuvens.dispose();
  dobras.dispose();
  base.dispose();
  return alvo;
}

const ESTRELA = /* glsl */ `
attribute vec3 cor; attribute float porte; uniform float avanco, rastro, escala; varying vec3 vCor; varying float vLuz;
const float FUNDO = ${PROFUNDIDADE}.;
vec4 lugar(float ponta) {
  vec3 p = position; p.z = mod(p.z + avanco, FUNDO) - FUNDO + 4.;
  vec4 v = viewMatrix * vec4(p, 1.); v.z -= ponta * rastro;
  vLuz = smoothstep(-FUNDO + 4., -FUNDO * .6, p.z) * smoothstep(4., -6., p.z); vCor = cor; return v;
}`;

export class Ceu {
  private nebulosa: WebGLRenderTarget;
  private fundo: Mesh<PlaneGeometry, ShaderMaterial>;
  private pontos: Points<BufferGeometry, ShaderMaterial>;
  private riscos: LineSegments<BufferGeometry, ShaderMaterial>;
  private cores: Clima = criarClima("#05060f", "#000000", "#000000", "#000000");
  private avanco = 0;

  constructor(render: WebGLRenderer, cena: Scene, leve: boolean) {
    this.nebulosa = assarNebulosa(render, leve);
    this.fundo = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      vertexShader: TELA, depthTest: false, depthWrite: false,
      uniforms: {
        mapa: { value: this.nebulosa.texture }, olhar: { value: new Vector2() }, proporcao: { value: 1 }, tempo: { value: 0 },
        fundo: { value: this.cores.fundo }, a: { value: this.cores.a }, b: { value: this.cores.b }, fio: { value: this.cores.fio },
      },
      fragmentShader: /* glsl */ `
uniform sampler2D mapa; uniform vec2 olhar; uniform float proporcao, tempo; uniform vec3 fundo, a, b, fio; varying vec2 vUv;
void main() {
  vec2 p = (vUv - .5) * vec2(proporcao, 1.) * .52; float t = tempo * .0011;
  vec4 longe = texture2D(mapa, p * .8 + olhar * .03 + vec2(t, .31));
  vec4 meio = texture2D(mapa, p + olhar * .07 + vec2(-t * 1.6, t * .7) + .18);
  vec4 perto = texture2D(mapa, p * 1.5 + olhar * .15 + vec2(t * 2.4, -t) + .57);
  // Grandes vazios escuros: a luz se junta em ilhas e deixa o texto respirar.
  float ilha = smoothstep(.2, .95, texture2D(mapa, p * .38 + olhar * .02 + .4).a);
  float poeira = mix(1., .12, perto.a);
  vec3 c = a * pow(longe.r, 2.4) * .8 + b * pow(meio.g, 2.4) * .8;
  c += fio * meio.b * longe.r * .5;
  c = fundo + (c * poeira + fio * perto.b * .05) * (.1 + .9 * ilha);
  vec2 q = vUv - .5; c *= 1. - dot(q, q) * 1.3;
  // Grão fino: sem ele, os tons escuros formam degraus.
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 330.;
  gl_FragColor = vec4(max(c, 0.), 1.);
  #include <colorspace_fragment>
}`,
    }));
    this.fundo.frustumCulled = false;
    this.fundo.renderOrder = -1000;
    cena.add(this.fundo);

    const quantas = leve ? 1100 : 3200;
    const [lugares, cores, portes] = [new Float32Array(quantas * 3), new Float32Array(quantas * 3), new Float32Array(quantas)];
    const c = new Color();
    for (let k = 0; k < quantas; k++) {
      // Fora do meio: nenhuma estrela passa por dentro da câmera.
      const r = 5 + Math.random() ** 0.7 * 95;
      const t = Math.random() * 2 * Math.PI;
      lugares.set([Math.cos(t) * r, Math.sin(t) * r * 0.75, Math.random() * PROFUNDIDADE], k * 3);
      c.set(["#ffffff", "#bcd2ff", "#ffe2bd", "#d9c2ff"][k % 4]!);
      cores.set([c.r, c.g, c.b], k * 3);
      portes[k] = Math.random() < 0.05 ? 3.2 : 0.6 + Math.random() * 1.2;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(lugares, 3));
    g.setAttribute("cor", new BufferAttribute(cores, 3));
    g.setAttribute("porte", new BufferAttribute(portes, 1));
    const uniforms = { avanco: { value: 0 }, rastro: { value: 0 }, escala: { value: 1 } };
    const comum = { uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending };
    this.pontos = new Points(g, new ShaderMaterial({
      ...comum,
      vertexShader: `${ESTRELA} void main() { vec4 v = lugar(0.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(porte * escala * 46. / -v.z, 1.7, 14. * escala); }`,
      fragmentShader: `varying vec3 vCor; varying float vLuz; void main() { float d = length(gl_PointCoord - .5) * 2.; float l = pow(max(1. - d, 0.), 2.2) * 1.5; gl_FragColor = vec4(vCor * l * vLuz, 1.); }`,
    }));

    const dobro = (de: Float32Array, n: number) => {
      const para = new Float32Array(de.length * 2);
      for (let k = 0; k < quantas; k++) for (let i = 0; i < 2 * n; i++) para[k * 2 * n + i] = de[k * n + (i % n)]!;
      return para;
    };
    const h = new BufferGeometry();
    h.setAttribute("position", new BufferAttribute(dobro(lugares, 3), 3));
    h.setAttribute("cor", new BufferAttribute(dobro(cores, 3), 3));
    h.setAttribute("porte", new BufferAttribute(dobro(portes, 1), 1));
    h.setAttribute("ponta", new BufferAttribute(new Float32Array(quantas * 2).map((_, k) => k % 2), 1));
    this.riscos = new LineSegments(h, new ShaderMaterial({
      ...comum,
      vertexShader: `attribute float ponta; ${ESTRELA} varying float vPonta; void main() { vPonta = ponta; gl_Position = projectionMatrix * lugar(ponta); }`,
      fragmentShader: `varying vec3 vCor; varying float vLuz; varying float vPonta; void main() { gl_FragColor = vec4(vCor * vLuz * (1. - vPonta) * .8, 1.); }`,
    }));
    for (const o of [this.pontos, this.riscos]) {
      o.frustumCulled = false;
      cena.add(o);
    }
  }

  /** `velocidade` em unidades por segundo; `mistura` de 0 a 1 leva as cores ao novo clima. */
  mover(clima: Clima, mistura: number, olharX: number, olharY: number, proporcao: number, velocidade: number, dt: number, escala: number) {
    for (const k of ["fundo", "a", "b", "fio"] as const) this.cores[k].lerp(clima[k], mistura);
    this.avanco = (this.avanco + velocidade * dt) % PROFUNDIDADE;
    const f = this.fundo.material.uniforms;
    (f.olhar!.value as Vector2).set(olharX, olharY);
    f.proporcao!.value = proporcao;
    f.tempo!.value += dt * (1 + velocidade * 0.25);
    const u = this.pontos.material.uniforms;
    u.avanco!.value = this.avanco;
    u.escala!.value = escala;
    u.rastro!.value = Math.max(0, velocidade - 6) * 0.09;
    this.riscos.visible = velocidade > 6;
  }

  liberar() {
    this.nebulosa.dispose();
    for (const o of [this.fundo, this.pontos, this.riscos]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
