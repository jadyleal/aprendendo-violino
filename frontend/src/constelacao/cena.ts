/** Teoria em 3D: o "f" do violino desenhado em poeira e uma estrela por lição. */

import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry,
  Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Points, PointsMaterial, Scene, SphereGeometry, Sprite,
  SpriteMaterial, Vector3, WebGLRenderer,
} from "three";
import { brilho } from "../galaxia/textura";
import { CONTORNO, type Estrela, lugarNoCaminho, orientar } from "./pontos";

export interface NaTela { x: number; y: number; raio: number }

const APAGADA = new Color("#7f8fe0");
const ACESA = new Color("#ffd27a");
const BRANCO = new Color("#ffffff");
const RAIO = 0.26;
/** Altura reservada para o nome da estrela mais baixa. */
const NOME_PX = 76;
/** Tempo entre uma estrela aparecer e a seguinte, ao abrir. */
const ENTRE_ESTRELAS_S = 0.16;

/** Brilho em cruz das estrelas acesas. */
function raios(): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 256;
  const g = tela.getContext("2d")!;
  g.translate(128, 128);
  g.globalCompositeOperation = "lighter";
  for (const [angulo, tamanho, forca] of [[0, 126, 1], [90, 126, 1], [45, 62, 0.6], [135, 62, 0.6]] as const) {
    g.save();
    g.rotate((angulo * Math.PI) / 180);
    const luz = g.createLinearGradient(-tamanho, 0, tamanho, 0);
    luz.addColorStop(0, "rgb(255 255 255 / 0)");
    luz.addColorStop(0.5, `rgb(255 255 255 / ${forca})`);
    luz.addColorStop(1, "rgb(255 255 255 / 0)");
    g.fillStyle = luz;
    g.beginPath();
    g.moveTo(-tamanho, 0);
    g.quadraticCurveTo(0, -5, tamanho, 0);
    g.quadraticCurveTo(0, 5, -tamanho, 0);
    g.fill();
    g.restore();
  }
  return new CanvasTexture(tela);
}

interface Astro { grupo: Group; nucleo: Mesh<SphereGeometry, MeshBasicMaterial>; halo: Sprite; cruz: Sprite; luz: number }
interface Ligacao { fio: Mesh<CylinderGeometry, MeshBasicMaterial>; pulso: Sprite; de: Vector3; ate: Vector3; luz: number }

export class Constelacao {
  private render: WebGLRenderer;
  private cena = new Scene();
  private camera = new PerspectiveCamera(42, 1, 0.1, 200);
  private mundo = new Group();
  private luzSuave = brilho();
  private luzCruz = raios();
  private esfera = new SphereGeometry(RAIO, 24, 16);
  private cilindro = new CylinderGeometry(1, 1, 1, 8, 1, true);
  private astros: Astro[] = [];
  private ligacoes: Ligacao[] = [];
  private poeira: Points<BufferGeometry, PointsMaterial> | null = null;
  private estrelas: Estrela[] = [];
  private emPe: boolean | null = null;
  private giro = { x: 0.35, y: -0.9 };
  private alvo = { x: 0, y: 0 };
  private distancia = 40;
  private relogio = performance.now();
  private idade = 0;
  private tamanho = "";
  /** Índice da estrela apontada. */
  apontada: number | null = null;

  constructor(tela: HTMLCanvasElement, private leve: boolean) {
    this.render = new WebGLRenderer({ canvas: tela, alpha: true, antialias: !leve });
    this.cena.add(this.mundo);
  }

  definir(estrelas: Estrela[]) {
    this.estrelas = estrelas;
    if (this.astros.length !== estrelas.length) this.emPe = null;
  }

  private novoBrilho(mapa: CanvasTexture) {
    return new Sprite(new SpriteMaterial({
      map: mapa, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false,
    }));
  }

  private montar(emPe: boolean) {
    this.desmontar();
    this.emPe = emPe;
    const curva = new CatmullRomCurve3(CONTORNO.map((p) => new Vector3(...orientar(p, emPe))));
    const total = this.estrelas.length;
    const lugares = this.estrelas.map((_, k) => curva.getPointAt(lugarNoCaminho(k, total)));
    this.astros = lugares.map((lugar) => {
      const grupo = new Group();
      const nucleo = new Mesh(this.esfera, new MeshBasicMaterial());
      const halo = this.novoBrilho(this.luzSuave);
      const cruz = this.novoBrilho(this.luzCruz);
      grupo.add(halo, nucleo, cruz);
      grupo.position.copy(lugar);
      this.mundo.add(grupo);
      return { grupo, nucleo, halo, cruz, luz: 0 };
    });
    this.ligacoes = lugares.slice(1).map((ate, k) => {
      const de = lugares[k]!;
      const fio = new Mesh(this.cilindro, new MeshBasicMaterial({
        transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false,
      }));
      fio.position.copy(de).lerp(ate, 0.5);
      fio.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), ate.clone().sub(de).normalize());
      fio.scale.set(0.03, de.distanceTo(ate), 0.03);
      const pulso = this.novoBrilho(this.luzSuave);
      this.mundo.add(fio, pulso);
      return { fio, pulso, de, ate, luz: 0 };
    });

    const quantos = this.leve ? 1400 : 3600;
    const posicoes = new Float32Array(quantos * 3);
    const cores = new Float32Array(quantos * 3);
    const c = new Color();
    const p = new Vector3();
    for (let k = 0; k < quantos; k++) {
      const t = Math.random();
      curva.getPoint(t, p);
      // Mais larga no meio, como o recorte de verdade; alguns grãos escapam.
      const largura = (0.25 + 0.75 * Math.sin(Math.PI * t)) * (Math.random() < 0.15 ? 2.4 : 0.8);
      const espalhar = () => (Math.random() + Math.random() + Math.random() - 1.5) * largura;
      posicoes.set([p.x + espalhar(), p.y + espalhar(), p.z + espalhar() * 1.4], k * 3);
      c.setHSL(0.62 + 0.2 * t + 0.05 * Math.random(), 0.75, 0.4 + 0.3 * Math.random());
      cores.set([c.r, c.g, c.b], k * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(posicoes, 3));
    g.setAttribute("color", new BufferAttribute(cores, 3));
    this.poeira = new Points(g, new PointsMaterial({
      size: 0.17, map: this.luzSuave, vertexColors: true, transparent: true, opacity: 0.6,
      blending: AdditiveBlending, depthWrite: false,
    }));
    this.mundo.add(this.poeira);
  }

  private desmontar() {
    for (const { nucleo, halo, cruz } of this.astros) for (const o of [nucleo, halo, cruz]) o.material.dispose();
    for (const { fio, pulso } of this.ligacoes) for (const o of [fio, pulso]) o.material.dispose();
    this.poeira?.geometry.dispose();
    this.poeira?.material.dispose();
    this.mundo.clear();
  }

  girar(dx: number, dy: number) {
    const conter = (v: number, limite: number) => Math.min(limite, Math.max(-limite, v));
    this.alvo.y = conter(this.alvo.y + dx * 0.004, 0.85);
    this.alvo.x = conter(this.alvo.x + dy * 0.004, 0.6);
  }

  /** `topo` e `base` marcam, em pixels, a faixa livre entre os painéis. */
  desenhar(largura: number, altura: number, topo: number, base: number, calmo: boolean): NaTela[] {
    const agora = performance.now();
    const dt = Math.min(0.05, (agora - this.relogio) / 1000);
    this.relogio = agora;
    this.idade += dt;
    const ir = (de: number, para: number, ritmo: number) =>
      (calmo ? para : de + (para - de) * (1 - Math.exp(-dt * ritmo)));
    const emPe = altura > largura;
    if (emPe !== this.emPe) this.montar(emPe);
    const dpr = Math.min(devicePixelRatio || 1, this.leve ? 1.5 : 2);
    const chave = `${largura}x${altura}x${dpr}`;
    if (chave !== this.tamanho) {
      this.tamanho = chave;
      this.render.setPixelRatio(dpr);
      this.render.setSize(largura, altura, false);
      this.camera.aspect = largura / altura;
    }

    const s = agora / 1000;
    this.astros.forEach((a, k) => {
      const e = this.estrelas[k]!;
      // Ao abrir, as estrelas acendem uma a uma, no caminho.
      const chegou = calmo || this.idade > 0.3 + k * ENTRE_ESTRELAS_S;
      a.luz = ir(a.luz, chegou ? 0.18 + 0.52 * e.brilho + (e.acesa ? 0.3 : 0) : 0, 5);
      const cintila = calmo ? 1 : 1 + 0.08 * Math.sin(s * 2.3 + k * 1.9) + 0.05 * Math.sin(s * 5.1 + k);
      const foco = this.apontada === k ? 1.3 : 1;
      a.nucleo.material.color.copy(APAGADA).lerp(ACESA, e.brilho).lerp(BRANCO, 0.45);
      a.nucleo.scale.setScalar(Math.max(0.001, (0.55 + 0.75 * a.luz) * foco * Math.min(1, a.luz * 6)));
      a.halo.material.color.copy(APAGADA).lerp(ACESA, e.brilho);
      a.halo.material.opacity = Math.min(1, (0.3 + 0.42 * a.luz) * Math.min(1, a.luz * 6) * foco);
      a.halo.scale.setScalar((1.4 + 2.6 * a.luz) * cintila * foco);
      a.cruz.material.color.copy(ACESA).lerp(BRANCO, 0.4);
      a.cruz.material.opacity = e.acesa ? a.luz * 0.9 : 0;
      a.cruz.scale.setScalar(5 * a.luz * cintila * foco);
      a.cruz.material.rotation = calmo ? 0 : Math.sin(s * 0.3 + k) * 0.12;
    });
    this.ligacoes.forEach((l, k) => {
      const ligada = this.estrelas[k]!.acesa;
      l.luz = ir(l.luz, calmo || this.idade > 0.4 + k * ENTRE_ESTRELAS_S ? (ligada ? 1 : 0.22) : 0, 4);
      l.fio.material.color.copy(APAGADA).lerp(ACESA, ligada ? 1 : 0);
      l.fio.material.opacity = 0.75 * l.luz;
      // A luz corre da estrela acesa para a próxima lição.
      const t = (s * 0.35 + k * 0.2) % 1;
      l.pulso.position.lerpVectors(l.de, l.ate, t);
      l.pulso.scale.setScalar(0.9);
      l.pulso.material.color.copy(ACESA);
      l.pulso.material.opacity = ligada && !calmo ? Math.sin(Math.PI * t) * l.luz : 0;
    });

    // Parada, balança de leve: é o que mostra a profundidade.
    const balanco = calmo ? 0 : 1;
    this.giro.y = ir(this.giro.y, this.alvo.y + balanco * 0.1 * Math.sin(s * 0.35), 2.5);
    this.giro.x = ir(this.giro.x, this.alvo.x + balanco * 0.05 * Math.sin(s * 0.27 + 1), 2.5);
    this.mundo.rotation.set(this.giro.x, this.giro.y, 0);

    const meia = Math.tan((this.camera.fov * Math.PI) / 360);
    // Meia largura e meia altura do "f", com folga. Os nomes ficam embaixo das estrelas.
    const [w, h] = emPe ? [3.2, 8.8] : [10.2, 2.9];
    const livre = Math.max(80, base - topo - NOME_PX);
    this.distancia = ir(this.distancia,
      Math.max((h * altura) / (livre * meia), w / (meia * this.camera.aspect)) + 0.6, 2.5);
    this.camera.position.set(0, 0, this.distancia);
    this.camera.setViewOffset(largura, altura, 0, altura / 2 - (topo + livre / 2), largura, altura);
    this.render.render(this.cena, this.camera);

    const p = new Vector3();
    return this.astros.map((a) => {
      a.grupo.getWorldPosition(p);
      const longe = p.distanceTo(this.camera.position);
      p.project(this.camera);
      return {
        x: ((p.x + 1) / 2) * largura, y: ((1 - p.y) / 2) * altura, raio: (0.5 * altura) / (2 * meia * longe),
      };
    });
  }

  fechar() {
    this.desmontar();
    this.esfera.dispose();
    this.cilindro.dispose();
    this.luzSuave.dispose();
    this.luzCruz.dispose();
    this.render.dispose();
  }
}
