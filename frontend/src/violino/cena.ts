/** O violino em 3D, com o lugar do dedo aceso. */

import {
  AdditiveBlending, AmbientLight, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, PerspectiveCamera, RingGeometry, SRGBColorSpace, Scene,
  SphereGeometry, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { COR_CORDA } from "../componentes/Pauta";
import { brilho } from "../galaxia/textura";
import { CORDAS } from "../musica/digitacao";
import {
  CORDA_MM, type Lugar, abaulado, distanciaDaPestana, xDaCorda, zDaCorda, zDoEspelho,
} from "./medidas";
import { FUNDO_CORPO, TOPO_VOLUTA, criarModelo, pontasDaCorda } from "./modelo";

export type Vista = "braco" | "inteiro";
export interface Pedido {
  atual: Lugar | null;
  proximo: Lugar | null;
  vista: Vista;
  /** Semitom mais alto que precisa caber na vista do braço. */
  alcance: number;
  calmo: boolean;
}

const EIXO = new Vector3(0, 1, 0);
const NOMES = CORDAS.map((c) => c.nome);
const CORES = CORDAS.map((c) => new Color(COR_CORDA[c.id]));
const ESPESSURA = [0.42, 0.38, 0.32, 0.24];

function letreiro(texto: string, cor: string): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = 192;
  tela.height = 128;
  const g = tela.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.font = `800 ${texto.length > 1 ? 74 : 104}px "Segoe UI", system-ui, sans-serif`;
  g.lineWidth = 18;
  g.strokeStyle = "#04060f";
  g.strokeText(texto, 96, 68);
  g.fillStyle = cor;
  g.fillText(texto, 96, 68);
  const t = new CanvasTexture(tela);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Cilindro unitário esticado entre dois pontos. */
function esticar(m: Mesh, a: Vector3, b: Vector3, raio: number) {
  m.position.copy(a).lerp(b, 0.5);
  const d = b.clone().sub(a);
  m.scale.set(raio, Math.max(0.01, d.length()), raio);
  m.quaternion.setFromUnitVectors(EIXO, d.normalize());
}

interface Fio { presa: Mesh; soa: Mesh; aura: Mesh; material: MeshStandardMaterial; brilha: MeshBasicMaterial }

export class CenaViolino {
  private render: WebGLRenderer;
  private cena = new Scene();
  private camera = new PerspectiveCamera(30, 1, 10, 6000);
  /** Gira em torno do ponto observado. */
  private eixo = new Group();
  private corpo = new Group();
  private modelo = criarModelo();
  private cilindro = new CylinderGeometry(1, 1, 1, 8, 1, true);
  private esfera = new SphereGeometry(1, 24, 16);
  private luz = brilho();
  private fios: Fio[];
  private marca: { grupo: Group; bola: Mesh<SphereGeometry, MeshStandardMaterial>; halo: Sprite; numero: Sprite };
  private aviso: Mesh<RingGeometry, MeshBasicMaterial>;
  private letreiros = new Map<string, CanvasTexture>();
  private nomes: Sprite[];
  private ambiente;
  private giro = { x: -0.5, y: 0.5 };
  private arraste = { x: 0, y: 0 };
  private centro = new Vector3(0, -80, 10);
  private distancia = 900;
  private dedo = new Vector3();
  private corda = -1;
  private relogio = performance.now();
  private tempo = 0;
  private tamanho = "";

  constructor(tela: HTMLCanvasElement, private leve: boolean) {
    this.render = new WebGLRenderer({ canvas: tela, alpha: true, antialias: true });
    const gerador = new PMREMGenerator(this.render);
    this.ambiente = gerador.fromScene(new RoomEnvironment(), 0.04);
    gerador.dispose();
    const { cena } = this;
    cena.environment = this.ambiente.texture;
    cena.environmentIntensity = 0.4;
    cena.add(new AmbientLight("#aab4ff", 0.35));
    for (const [cor, forca, x, y, z] of [
      ["#fff0d8", 2.2, -0.5, 0.8, 1], ["#7b5cff", 1.7, -1, -0.2, -0.6], ["#3aa0ff", 1.1, 1, 0.1, -0.5],
    ] as const) {
      const l = new DirectionalLight(cor, forca);
      l.position.set(x, y, z);
      cena.add(l);
    }
    cena.add(this.eixo);
    this.eixo.add(this.corpo);
    this.corpo.add(this.modelo.grupo);

    this.fios = CORES.map((cor, k) => {
      const material = new MeshStandardMaterial({ color: cor.clone().lerp(new Color("#d9dcf0"), 0.45), roughness: 0.3, metalness: 0.7 });
      const brilha = new MeshBasicMaterial({ color: cor, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
      const fio = {
        material, brilha, presa: new Mesh(this.cilindro, material), soa: new Mesh(this.cilindro, material),
        aura: new Mesh(this.cilindro, brilha),
      };
      const { cravelha, estandarte } = pontasDaCorda(k);
      const [topo, base] = [this.naCorda(k, 0), this.naCorda(k, -CORDA_MM)];
      for (const [a, b] of [[cravelha, topo], [base, estandarte]] as const) {
        const m = new Mesh(this.cilindro, material);
        esticar(m, a, b, ESPESSURA[k]!);
        this.corpo.add(m);
      }
      this.corpo.add(fio.presa, fio.soa, fio.aura);
      return fio;
    });

    const grupo = new Group();
    const bola = new Mesh(this.esfera, new MeshStandardMaterial({ roughness: 0.25, emissiveIntensity: 0.7 }));
    const halo = new Sprite(new SpriteMaterial({ map: this.luz, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, depthTest: false }));
    const numero = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
    numero.renderOrder = 3;
    grupo.add(bola, halo, numero);
    this.corpo.add(grupo);
    this.marca = { grupo, bola, halo, numero };
    this.aviso = new Mesh(new RingGeometry(2.1, 3.1, 32), new MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false }));
    this.aviso.renderOrder = 2;
    this.corpo.add(this.aviso);
    this.nomes = NOMES.map((nome, k) => {
      const s = new Sprite(new SpriteMaterial({ map: this.letreiro(nome, COR_CORDA[CORDAS[k]!.id]), transparent: true, depthTest: false }));
      s.renderOrder = 2;
      s.position.set((k - 1.5) * 14, 15, 14);
      s.scale.set(16, 10.7, 1);
      this.corpo.add(s);
      return s;
    });
  }

  private letreiro(texto: string, cor: string) {
    const chave = texto + cor;
    let t = this.letreiros.get(chave);
    if (!t) this.letreiros.set(chave, t = letreiro(texto, cor));
    return t;
  }

  private naCorda = (corda: number, y: number) => new Vector3(xDaCorda(corda, y), y, zDaCorda(corda, y));

  /** Ponto do espelho onde o dedo aperta. Na corda solta, a pestana. */
  private noEspelho({ corda, semitons }: Lugar): Vector3 {
    const y = -distanciaDaPestana(semitons);
    if (!semitons) return this.naCorda(corda, 0);
    const x = xDaCorda(corda, y);
    return new Vector3(x, y, zDoEspelho(y) - abaulado(x) + ESPESSURA[corda]!);
  }

  girar(dx: number, dy: number) {
    this.arraste.y += dx * 0.009;
    this.arraste.x = Math.min(1.1, Math.max(-1.1, this.arraste.x + dy * 0.007));
  }

  endireitar() {
    // Pelo caminho mais curto: várias voltas não se desfazem uma a uma.
    this.giro.y -= Math.round(this.arraste.y / (2 * Math.PI)) * 2 * Math.PI;
    this.arraste = { x: 0, y: 0 };
  }

  desenhar(largura: number, altura: number, { atual, proximo, vista, alcance, calmo }: Pedido) {
    const agora = performance.now();
    const dt = Math.min(0.05, (agora - this.relogio) / 1000);
    this.relogio = agora;
    this.tempo += dt;
    const passo = (ritmo: number) => (calmo ? 1 : 1 - Math.exp(-dt * ritmo));
    const dpr = Math.min(devicePixelRatio || 1, this.leve ? 1.5 : 2);
    const chave = `${largura}x${altura}x${dpr}`;
    if (chave !== this.tamanho) {
      this.tamanho = chave;
      this.render.setPixelRatio(dpr);
      this.render.setSize(largura, altura, false);
      this.camera.aspect = largura / altura;
    }

    // O dedo desliza na mesma corda e salta entre cordas.
    if (atual) {
      const alvo = this.noEspelho(atual);
      if (this.corda !== atual.corda) this.dedo.copy(alvo);
      this.dedo.lerp(alvo, passo(22));
    }
    this.corda = atual?.corda ?? -1;
    this.fios.forEach((f, k) => {
      const soando = k === this.corda;
      const [topo, base] = [this.naCorda(k, 0), this.naCorda(k, -CORDA_MM)];
      const aperta = soando && atual!.semitons > 0 ? this.dedo : topo;
      esticar(f.presa, topo, aperta, ESPESSURA[k]!);
      f.presa.visible = aperta !== topo;
      esticar(f.soa, aperta, base, ESPESSURA[k]!);
      const pulso = calmo ? 1 : 0.8 + 0.2 * Math.sin(this.tempo * 9);
      esticar(f.aura, aperta, base, soando ? 1.5 * pulso : 0.01);
      f.brilha.opacity += ((soando ? 0.6 : 0) - f.brilha.opacity) * passo(14);
      f.material.emissive.copy(CORES[k]!).multiplyScalar(soando ? 0.9 : 0.12);
    });

    const { grupo, bola, halo, numero } = this.marca;
    grupo.visible = atual !== null;
    if (atual) {
      const cor = CORES[atual.corda]!;
      grupo.position.copy(this.dedo);
      bola.material.color.copy(cor);
      bola.material.emissive.copy(cor);
      // A ponta do dedo cobre uns 8 mm. Na corda solta, só o aviso na pestana.
      bola.visible = atual.semitons > 0;
      bola.scale.set(3.6, 4.4, 2.2);
      halo.material.color.copy(cor);
      halo.scale.setScalar(22 + (calmo ? 0 : 3 * Math.sin(this.tempo * 5)));
      const mapa = this.letreiro(atual.texto, "#ffffff");
      if (numero.material.map !== mapa) {
        numero.material.map = mapa;
        numero.material.needsUpdate = true;
      }
      numero.position.set(0, 0, 6);
      numero.scale.set(16.5, 11, 1);
    }
    const mostrarAviso = proximo !== null
      && !(atual && atual.corda === proximo.corda && atual.semitons === proximo.semitons);
    this.aviso.visible = mostrarAviso;
    if (mostrarAviso) {
      this.aviso.position.copy(this.noEspelho(proximo)).z += 1;
      this.aviso.material.color.copy(CORES[proximo.corda]!);
    }

    const braco = vista === "braco";
    for (const n of this.nomes) n.visible = braco;
    // O que precisa aparecer, em milímetros.
    const [cima, baixo] = braco ? [24, -Math.max(120, distanciaDaPestana(alcance) + 16)]
      : [TOPO_VOLUTA + 6, FUNDO_CORPO - 14];
    const meiaLargura = braco ? 34 : 112;
    const meia = Math.tan((this.camera.fov * Math.PI) / 360);
    const distancia = Math.max((cima - baixo) / 2 / meia, meiaLargura / (meia * this.camera.aspect)) + (braco ? 20 : 70);
    this.distancia += (distancia - this.distancia) * passo(4);
    this.centro.lerp(new Vector3(0, (cima + baixo) / 2, braco ? 20 : 8), passo(4));
    const balanco = calmo ? 0 : Math.sin(this.tempo * 0.5);
    const [gx, gy] = braco ? [-0.42, 0.12 + 0.1 * balanco] : [-0.22, 0.35 + 0.4 * balanco];
    this.giro.x += (gx + this.arraste.x - this.giro.x) * passo(5);
    this.giro.y += (gy + this.arraste.y - this.giro.y) * passo(5);
    this.eixo.rotation.set(this.giro.x, this.giro.y, 0);
    this.corpo.position.copy(this.centro).negate();
    this.camera.position.set(0, 0, this.distancia);
    this.camera.updateProjectionMatrix();
    this.render.render(this.cena, this.camera);
  }

  fechar() {
    this.modelo.liberar();
    for (const f of this.fios) {
      f.material.dispose();
      f.brilha.dispose();
    }
    this.marca.bola.material.dispose();
    this.marca.halo.material.dispose();
    this.marca.numero.material.dispose();
    this.aviso.geometry.dispose();
    this.aviso.material.dispose();
    for (const n of this.nomes) n.material.dispose();
    for (const t of this.letreiros.values()) t.dispose();
    this.cilindro.dispose();
    this.esfera.dispose();
    this.luz.dispose();
    this.ambiente.dispose();
    this.render.dispose();
  }
}
