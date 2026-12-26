/** Planetas e sol calculados na placa de vídeo: nítidos de longe, na galáxia, e de perto, no pouso. */

import { AdditiveBlending, BackSide, Color, SRGBColorSpace, ShaderMaterial, Vector3 } from "three";

/** Ruído de valor em 3D, contínuo em toda a esfera: não há emenda nem polos esticados. */
export const RUIDO = /* glsl */ `
float sorte(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float ruido(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(mix(sorte(i), sorte(i + vec3(1,0,0)), f.x), mix(sorte(i + vec3(0,1,0)), sorte(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(sorte(i + vec3(0,0,1)), sorte(i + vec3(1,0,1)), f.x), mix(sorte(i + vec3(0,1,1)), sorte(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float nuvem(vec3 p) {
  float s = 0., a = .5;
  for (int k = 0; k < OITAVAS; k++) { s += a * ruido(p); p = p.yzx * 2.03 + 17.1; a *= .5; }
  return s;
}
float nuvemLeve(vec3 p) { return .55 * ruido(p) + .3 * ruido(p.yzx * 2.03 + 17.1) + .15 * ruido(p.zxy * 4.1 + 5.3); }`;

const VERTICE = /* glsl */ `
varying vec3 vNormal; varying vec3 vOlho; varying vec3 vLugar;
void main() {
  vLugar = normalize(position); vNormal = normalize(normalMatrix * normal);
  vec4 p = modelViewMatrix * vec4(position, 1.); vOlho = -p.xyz; gl_Position = projectionMatrix * p;
}`;

export interface OpcoesPlaneta { detalhe?: number; luz?: Vector3 }

/** Sempre igual para a mesma música: gasoso ou rochoso, com a cor do tom. */
export function criarMaterialPlaneta(id: number, matiz: number, { detalhe = 5, luz = new Vector3(-0.55, 0.6, 0.6) }: OpcoesPlaneta = {}) {
  const m = new ShaderMaterial({
    // Um programa por tipo de planeta: metade do que a placa precisa preparar.
    defines: { OITAVAS: detalhe, GASOSO: id % 2 === 0 ? 1 : 0 },
    uniforms: {
      semente: { value: ((id * 7.919) % 61) + 3 }, faixas: { value: 3.2 + (id % 5) * 0.7 },
      tempo: { value: 0 }, luz: { value: luz.clone().normalize() }, escuro: { value: 1 },
      c0: { value: new Color() }, c1: { value: new Color() }, c2: { value: new Color() }, c3: { value: new Color() }, ar: { value: new Color() },
    },
    vertexShader: VERTICE,
    fragmentShader: /* glsl */ `
uniform float semente, faixas, tempo, escuro; uniform vec3 luz, c0, c1, c2, c3, ar;
varying vec3 vNormal; varying vec3 vOlho; varying vec3 vLugar;
${RUIDO}
vec3 rampa(float t) { t = clamp(t, 0., 1.) * 3.; return t < 1. ? mix(c0, c1, t) : t < 2. ? mix(c1, c2, t - 1.) : mix(c2, c3, t - 2.); }
void main() {
  vec3 N = normalize(vNormal), V = normalize(vOlho), p = vLugar + semente;
  vec3 desvio = vec3(nuvemLeve(p * 2.1), nuvemLeve(p * 2.1 + 9.), nuvemLeve(p * 2.1 + 21.)) - .5;
  float relevo, agua = 0.; vec3 cor;
#if GASOSO
    float n = nuvem(vec3(p.x * 1.6, p.y * 5., p.z * 1.6) + desvio * 1.7 + tempo * .02);
    float faixa = .5 + .5 * sin((vLugar.y * faixas + n * 1.9 + desvio.x * .8) * 3.14159);
    relevo = faixa * .35 + n * .5;
    cor = rampa(faixa * .78 + n * .3) * (.82 + .4 * n);
#else
    float h = nuvem(p * 2.4 + desvio * 1.5);
    float mar = .47; agua = 1. - smoothstep(mar - .012, mar + .012, h);
    float gelo = smoothstep(.74, .86, abs(vLugar.y) + (h - .5) * .5);
    relevo = max(h, mar) * 1.7;
    cor = mix(rampa(.42 + (h - mar) * 2.6), mix(c0 * .7, c1, smoothstep(.2, mar, h) * .75), agua);
    cor = mix(cor, c3, gelo); agua *= 1. - gelo;
    float veu = smoothstep(.5, .74, nuvem(p * 3. + desvio * 2.4 + vec3(tempo * .03, 0., 0.)));
    cor = mix(cor, vec3(.8, .84, .95), veu * .5); agua *= 1. - veu;
#endif
  // Grão fino, para o chão ter o que ver de perto.
  // De longe ele seria menor que um pixel e cintilaria: some antes disso.
  float nitido = 1. - smoothstep(.12, .5, length(fwidth(vLugar)) * 13.);
  float grao = mix(.5, nuvem(p * 13. + desvio * 5.), nitido);
  cor *= .62 + .76 * grao; relevo = relevo * (.35 + .65 * nitido) + (grao - .5) * .28;
  // Relevo pela variação entre pixels vizinhos: custa quase nada.
  vec3 dx = dFdx(-vOlho), dy = dFdy(-vOlho);
  vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(relevo) * r1 + dFdy(relevo) * r2);
  float tamanho = length(vOlho) * .035 + .02;
  vec3 M = normalize(abs(det) * N - g * tamanho);
  float sol = dot(N, luz), dia = smoothstep(-.22, .75, sol);
  float volume = clamp(dot(M, luz) - sol + 1., .45, 1.6);
  vec3 c = cor * (.03 + .95 * dia * volume);
  c += pow(max(dot(reflect(-luz, N), V), 0.), 42.) * agua * dia * vec3(1., .95, .85) * .9;
  float beira = pow(1. - clamp(dot(N, V), 0., 1.), 2.6);
  c += ar * beira * (.12 + .8 * smoothstep(-.5, .6, sol));
  gl_FragColor = vec4(c * escuro, 1.);
  #include <colorspace_fragment>
}`,
  });
  pintarPlaneta(m, matiz);
  return m;
}

export function pintarPlaneta(m: ShaderMaterial, matiz: number) {
  const u = m.uniforms;
  const cor = (alvo: string, dm: number, s: number, l: number) =>
    (u[alvo]!.value as Color).setHSL((matiz + dm + 1) % 1, s, l, SRGBColorSpace);
  cor("c0", 0.07, 0.7, 0.2);
  cor("c1", 0, 0.72, 0.46);
  cor("c2", -0.07, 0.7, 0.6);
  cor("c3", -0.12, 0.42, 0.82);
  cor("ar", 0.01, 0.95, 0.68);
}

/** Atmosfera: uma casca um pouco maior, que só brilha para fora da borda. */
export function criarMaterialAr(matiz: number, escala: number) {
  return new ShaderMaterial({
    uniforms: {
      cor: { value: new Color().setHSL(matiz, 0.95, 0.66, SRGBColorSpace) }, luz: { value: new Vector3(-0.55, 0.6, 0.6).normalize() },
      borda: { value: Math.sqrt(1 - 1 / (escala * escala)) }, forca: { value: 1 },
    },
    vertexShader: VERTICE, transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending,
    fragmentShader: /* glsl */ `
uniform vec3 cor, luz; uniform float borda, forca; varying vec3 vNormal; varying vec3 vOlho; varying vec3 vLugar;
void main() {
  vec3 N = normalize(vNormal); float f = clamp(-dot(N, normalize(vOlho)) / borda, 0., 1.);
  float lado = .25 + .9 * smoothstep(-.6, .7, dot(N, luz));
  gl_FragColor = vec4(cor * lado * forca * (pow(f, 3.) * .95 + pow(f, 14.) * .7), 1.);
  #include <colorspace_fragment>
}`,
  });
}

/** Superfície de estrela: grãos que fervem e a borda mais quente. */
export function criarMaterialSol(detalhe = 4) {
  return new ShaderMaterial({
    defines: { OITAVAS: detalhe },
    uniforms: {
      tempo: { value: 0 }, luz: { value: 1 }, quente: { value: new Color("#fff0bd") }, fria: { value: new Color("#ff7a18") },
    },
    vertexShader: VERTICE,
    fragmentShader: /* glsl */ `
uniform float tempo, luz; uniform vec3 quente, fria; varying vec3 vNormal; varying vec3 vOlho; varying vec3 vLugar;
${RUIDO}
void main() {
  float a = nuvem(vLugar * 3.2 + vec3(0., tempo * .05, 0.));
  float b = nuvem(vLugar * 7. + a * 3. - vec3(tempo * .09, 0., tempo * .06));
  float olho = clamp(dot(normalize(vNormal), normalize(vOlho)), 0., 1.);
  float t = smoothstep(.2, .72, b * .75 + a * .35) * .75 + olho * .4;
  vec3 c = mix(fria * .75, quente, clamp(t, 0., 1.)) * (.85 + .75 * t);
  gl_FragColor = vec4(c * luz + fria * pow(1. - olho, 2.) * .7 * luz, 1.);
  #include <colorspace_fragment>
}`,
  });
}
