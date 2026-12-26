/** Biblioteca em 3D: um sol, órbitas e um planeta por música. */

import {
  AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight,
  DoubleSide, Group, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Points, PointsMaterial,
  RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from "three";
import { type Planeta, lugarNaGalaxia, orbitasUsadas, raioDaOrbita } from "./orbitas";
import { criarSuperficie } from "./textura";

/** Onde o planeta aparece na tela, em pixels. */
export interface NaTela { x: number; y: number; raio: number; distancia: number }

interface Astro {
  dados: Planeta;
  grupo: Group;
  corpo: Mesh<SphereGeometry, MeshStandardMaterial>;
  halo: Sprite;
  anel: Mesh;
  orbita: number;
  angulo: number;
  alvoAngulo: number;
  distancia: number;
  escala: number;
  alvoEscala: number;
}

const VISTA = { giro: 0.4, inclinacao: 0.55 };
const LIMITE_INCLINACAO = [0.12, 1.35] as const;

/** Faixas de gelo e poeira, com falhas, para o anel das favoritas. */
function faixasDoAnel(): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 512;
  const g = tela.getContext("2d")!;
  for (let r = 180; r < 255; r++) {
    const t = (r - 180) / 75;
    const densidade = Math.sin(Math.PI * t) * (0.55 + 0.45 * Math.sin(r * 0.9) * Math.sin(r * 0.23));
    g.strokeStyle = `rgb(255 ${Math.round(205 + 40 * t)} ${Math.round(140 + 90 * t)} / ${Math.max(0, densidade).toFixed(3)})`;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(256, 256, r, 0, 2 * Math.PI);
    g.stroke();
  }
  return new CanvasTexture(tela);
}

function brilho(): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 128;
  const g = tela.getContext("2d")!;
  const luz = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  luz.addColorStop(0, "rgb(255 255 255 / 1)");
  luz.addColorStop(0.35, "rgb(255 255 255 / 0.45)");
  luz.addColorStop(1, "rgb(255 255 255 / 0)");
  g.fillStyle = luz;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(tela);
}

export class Galaxia {
  private render: WebGLRenderer;
  private cena = new Scene();
  private camera = new PerspectiveCamera(45, 1, 0.1, 400);
  private astros = new Map<number, Astro>();
  private esfera: SphereGeometry;
  private luzSuave = brilho();
  private gelo = faixasDoAnel();
  private geometriaAnel = new RingGeometry(1.45, 2.05, 64);
  private orbitas: LineLoop[] = [];
  private nucleo: Mesh<SphereGeometry, MeshBasicMaterial>;
  private giroDaOrbita: number[] = [];
  private poeira: Points<BufferGeometry, PointsMaterial>;
  private sol: Sprite;
  private semSuperficie: Astro[] = [];
  private giro = VISTA.giro - 1.2;
  private inclinacao = 1.1;
  private alvoGiro = VISTA.giro;
  private alvoInclinacao = VISTA.inclinacao;
  private zoom = 1;
  private distancia = 90;
  private centro = new Vector3();
  private desvio = { x: 0, y: 0 };
  private escolhido: number | null = null;
  private relogio = performance.now();
  private tamanho = "";
  /** Alguém aponta para um planeta: as órbitas esperam. */
  parada = false;

  constructor(tela: HTMLCanvasElement, private leve: boolean) {
    this.render = new WebGLRenderer({ canvas: tela, alpha: true, antialias: !leve });
    this.esfera = new SphereGeometry(1, leve ? 24 : 40, leve ? 16 : 28);
    const { cena, camera } = this;
    cena.add(new AmbientLight("#b9c4ff", 0.55));
    // Luz presa à câmera: o lado que se vê nunca fica no escuro.
    const luz = new DirectionalLight("#fff4e0", 2.6);
    luz.position.set(-6, 7, 3);
    camera.add(luz, luz.target);
    luz.target.position.set(0, 0, -10);
    cena.add(camera);

    this.nucleo = new Mesh(this.esfera, new MeshBasicMaterial({ color: "#fff1cf", map: criarSuperficie(3, 0.1) }));
    this.nucleo.scale.setScalar(1.3);
    this.sol = this.novoHalo("#ffb45c", 0.95);
    this.sol.scale.setScalar(9);
    cena.add(this.nucleo, this.sol);
    this.poeira = this.criarPoeira(leve ? 1500 : 4500);
    cena.add(this.poeira);
  }

  private novoHalo(cor: string | Color, opacidade: number) {
    return new Sprite(new SpriteMaterial({
      map: this.luzSuave, color: cor, transparent: true, opacity: opacidade,
      blending: AdditiveBlending, depthWrite: false,
    }));
  }

  /** Braços da galáxia: dois espirais de grãos de luz. */
  private criarPoeira(quantos: number) {
    const posicoes = new Float32Array(quantos * 3);
    const cores = new Float32Array(quantos * 3);
    const c = new Color();
    for (let k = 0; k < quantos; k++) {
      const r = 2 + Math.random() ** 0.8 * 34;
      const espalhar = () => (Math.random() - 0.5) * (Math.random() + 0.3) * (2 + r * 0.28);
      const a = r * 0.2 + (k % 2) * Math.PI;
      posicoes.set([Math.cos(a) * r + espalhar(), espalhar() * 0.35, Math.sin(a) * r + espalhar()], k * 3);
      c.setHSL(0.6 + Math.random() * 0.28, 0.75, 0.45 + 0.3 * Math.random());
      cores.set([c.r, c.g, c.b], k * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(posicoes, 3));
    g.setAttribute("color", new BufferAttribute(cores, 3));
    return new Points(g, new PointsMaterial({
      size: 0.3, map: this.luzSuave, vertexColors: true, transparent: true, opacity: 0.65,
      blending: AdditiveBlending, depthWrite: false,
    }));
  }

  /** Todas as músicas e, na ordem em que devem ficar, as que passam na busca. */
  definir(todas: Planeta[], visiveis: number[]) {
    const ids = new Set(todas.map((p) => p.id));
    for (const [id, a] of this.astros) {
      if (ids.has(id)) continue;
      this.soltar(a);
      this.astros.delete(id);
    }
    for (const dados of todas) {
      const a = this.astros.get(dados.id) ?? this.nascer(dados);
      if (a.dados.matiz !== dados.matiz && !this.semSuperficie.includes(a)) this.semSuperficie.push(a);
      a.dados = dados;
      const k = visiveis.indexOf(dados.id);
      a.alvoEscala = k < 0 ? 0 : 1;
      a.anel.visible = dados.favorita;
      if (k < 0) continue;
      const lugar = lugarNaGalaxia(k, visiveis.length);
      a.orbita = lugar.orbita;
      a.alvoAngulo = lugar.angulo;
      if (a.escala < 0.01) {
        a.angulo = lugar.angulo;
        a.distancia = raioDaOrbita(lugar.orbita) * 0.4;
      }
    }
    const quantas = orbitasUsadas(visiveis.length);
    while (this.orbitas.length < quantas) {
      const r = raioDaOrbita(this.orbitas.length);
      const volta = Array.from({ length: 160 }, (_, k) => (k / 160) * 2 * Math.PI);
      const o = new LineLoop(
        new BufferGeometry().setFromPoints(volta.map((t) => new Vector3(Math.cos(t) * r, 0, Math.sin(t) * r))),
        new LineBasicMaterial({ color: "#8f9bff", transparent: true, opacity: 0.45, depthWrite: false }));
      this.orbitas.push(o);
      this.giroDaOrbita.push(0);
      this.cena.add(o);
    }
    this.orbitas.forEach((o, k) => { o.visible = k < quantas; });
  }

  private nascer(dados: Planeta): Astro {
    const grupo = new Group();
    const corpo = new Mesh(this.esfera, new MeshStandardMaterial({ color: "#7780b8", roughness: 0.85 }));
    corpo.scale.setScalar(dados.raio);
    corpo.rotation.z = 0.25;
    const halo = this.novoHalo(new Color().setHSL(dados.matiz, 0.9, 0.6), 0);
    const anel = new Mesh(this.geometriaAnel, new MeshBasicMaterial({
      map: this.gelo, transparent: true, side: DoubleSide, depthWrite: false,
    }));
    anel.rotation.set(-1.15, 0.35, 0);
    grupo.add(halo, corpo, anel);
    this.cena.add(grupo);
    const a: Astro = {
      dados, grupo, corpo, halo, anel, orbita: 0, angulo: 0, alvoAngulo: 0, distancia: 0, escala: 0, alvoEscala: 1,
    };
    this.astros.set(dados.id, a);
    this.semSuperficie.push(a);
    return a;
  }

  private soltar(a: Astro) {
    this.cena.remove(a.grupo);
    a.corpo.material.map?.dispose();
    a.corpo.material.dispose();
    a.halo.material.dispose();
    (a.anel.material as MeshBasicMaterial).dispose();
    this.semSuperficie = this.semSuperficie.filter((x) => x !== a);
  }

  escolher(id: number | null) {
    this.escolhido = id;
  }

  girar(dx: number, dy: number) {
    this.alvoGiro -= dx * 0.006;
    this.alvoInclinacao = Math.min(LIMITE_INCLINACAO[1],
      Math.max(LIMITE_INCLINACAO[0], this.alvoInclinacao + dy * 0.005));
  }

  aproximar(fator: number) {
    this.zoom = Math.min(1.6, Math.max(0.35, this.zoom * fator));
  }

  desenhar(largura: number, altura: number, calmo: boolean): Map<number, NaTela> {
    const agora = performance.now();
    const dt = Math.min(0.05, (agora - this.relogio) / 1000);
    this.relogio = agora;
    const ir = (de: number, para: number, ritmo: number) =>
      (calmo ? para : de + (para - de) * (1 - Math.exp(-dt * ritmo)));
    const dpr = Math.min(devicePixelRatio || 1, this.leve ? 1.5 : 2);
    const chave = `${largura}x${altura}x${dpr}`;
    if (chave !== this.tamanho) {
      this.tamanho = chave;
      this.render.setPixelRatio(dpr);
      this.render.setSize(largura, altura, false);
      this.camera.aspect = largura / altura;
    }
    // Uma superfície por quadro: abrir a tela com muitas músicas não trava.
    const nova = this.semSuperficie.shift();
    if (nova) {
      const m = nova.corpo.material;
      m.map?.dispose();
      m.map = criarSuperficie(nova.dados.id, nova.dados.matiz);
      m.color.set("#ffffff");
      m.needsUpdate = true;
      nova.halo.material.color.setHSL(nova.dados.matiz, 0.9, 0.6);
    }

    const anda = !calmo && !this.parada && this.escolhido === null;
    this.giroDaOrbita = this.giroDaOrbita.map((g, k) => (anda ? g + (dt * 0.06) / (1 + k * 0.6) : g));
    if (!calmo) {
      this.poeira.rotation.y -= dt * 0.012;
      this.nucleo.rotation.y += dt * 0.08;
    }
    // De perto, os grãos viram borrões: somem enquanto há planeta escolhido.
    this.poeira.material.opacity = ir(this.poeira.material.opacity, this.escolhido === null ? 0.65 : 0.06, 4);
    this.sol.material.opacity = calmo ? 0.95 : 0.88 + 0.1 * Math.sin(agora / 900);

    let borda = raioDaOrbita(0);
    for (const a of this.astros.values()) {
      a.escala = ir(a.escala, a.alvoEscala, 5);
      a.distancia = ir(a.distancia, raioDaOrbita(a.orbita), 3);
      // Pelo caminho mais curto em volta do sol.
      const falta = Math.atan2(Math.sin(a.alvoAngulo - a.angulo), Math.cos(a.alvoAngulo - a.angulo));
      a.angulo = ir(a.angulo, a.angulo + falta, 3);
      const t = a.angulo + (this.giroDaOrbita[a.orbita] ?? 0);
      a.grupo.position.set(Math.cos(t) * a.distancia, Math.sin(a.dados.id * 2.4) * 0.7, Math.sin(t) * a.distancia);
      a.grupo.visible = a.escala > 0.01;
      a.grupo.scale.setScalar(Math.max(0.001, a.escala));
      a.corpo.scale.setScalar(a.dados.raio);
      a.anel.scale.setScalar(a.dados.raio);
      if (!calmo) a.corpo.rotation.y += dt * 0.25;
      a.halo.scale.setScalar(a.dados.raio * (3 + a.dados.brilho * 2.2));
      a.halo.material.opacity = 0.16 + 0.7 * a.dados.brilho;
      if (a.alvoEscala) borda = Math.max(borda, raioDaOrbita(a.orbita) + 1.6);
    }

    // Longe, a galáxia inteira; com um planeta escolhido, a câmera voa até ele.
    const alvo = this.escolhido === null ? undefined : this.astros.get(this.escolhido);
    const emPe = this.camera.aspect < 1;
    const meia = Math.tan((this.camera.fov * Math.PI) / 360);
    let distancia = (borda / (meia * Math.min(this.camera.aspect, 1.5))) * (emPe ? 0.92 : 1.22) * this.zoom;
    const centro = new Vector3();
    if (alvo) {
      centro.copy(alvo.grupo.position);
      distancia = 3 + alvo.dados.raio * 4.2;
      const olhar = Math.atan2(centro.x, centro.z) + 0.55;
      this.alvoGiro = this.giro + Math.atan2(Math.sin(olhar - this.giro), Math.cos(olhar - this.giro));
    }
    this.giro = ir(this.giro, this.alvoGiro, 4);
    this.inclinacao = ir(this.inclinacao, alvo ? 0.28 : this.alvoInclinacao, 3.5);
    this.distancia = ir(this.distancia, distancia, 3);
    this.centro.x = ir(this.centro.x, centro.x, 4);
    this.centro.y = ir(this.centro.y, centro.y, 4);
    this.centro.z = ir(this.centro.z, centro.z, 4);
    // Abre espaço para a ficha: ao lado, ou embaixo com a tela em pé.
    this.desvio.x = ir(this.desvio.x, alvo && !emPe ? 0.16 : 0, 4);
    this.desvio.y = ir(this.desvio.y, alvo ? (emPe ? 0.2 : 0) : 0.05, 4);
    const plano = Math.cos(this.inclinacao) * this.distancia;
    this.camera.position.set(Math.sin(this.giro) * plano, Math.sin(this.inclinacao) * this.distancia,
      Math.cos(this.giro) * plano).add(this.centro);
    this.camera.lookAt(this.centro);
    this.camera.setViewOffset(largura, altura, this.desvio.x * largura, this.desvio.y * altura, largura, altura);
    this.render.render(this.cena, this.camera);

    const lugares = new Map<number, NaTela>();
    const p = new Vector3();
    for (const [id, a] of this.astros) {
      if (!a.alvoEscala) continue;
      p.copy(a.grupo.position);
      const longe = p.distanceTo(this.camera.position);
      p.project(this.camera);
      if (p.z > 1) continue;
      lugares.set(id, {
        x: ((p.x + 1) / 2) * largura, y: ((1 - p.y) / 2) * altura, distancia: longe,
        raio: (a.dados.raio * a.escala * altura) / (2 * meia * longe),
      });
    }
    return lugares;
  }

  fechar() {
    for (const a of this.astros.values()) this.soltar(a);
    this.cena.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      for (const x of [m.material].flat()) x?.dispose();
    });
    this.esfera.dispose();
    this.geometriaAnel.dispose();
    this.luzSuave.dispose();
    this.gelo.dispose();
    this.nucleo.material.map?.dispose();
    this.render.dispose();
  }
}
