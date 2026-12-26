/** Pista em 3D: as cordas somem no horizonte e as notas vêm até a linha. */

import {
  AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  DirectionalLight, Fog, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Points, PointsMaterial, RingGeometry, Scene, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { nomeAltura } from "../musica/alturas";
import { CORDAS } from "../musica/digitacao";
import { type Execucao, indiceEm } from "../musica/execucao";
import { textoDedo } from "../musica/musicxml";
import { COR_CORDA, COR_PROBLEMA } from "../componentes/Pauta";
import { SITUACOES } from "./ResultadoGravacao";
import type { Quadro } from "./desenho";

export type Quadro3D = Omit<Quadro, "vertical"> & { sequencia: number };

const LARGURA_CORDA = 2;
const LARGURA = LARGURA_CORDA * 4;
/** Até onde se vê, e quanto a pista passa da linha em direção a quem toca. */
const HORIZONTE = 46;
const FRENTE = 5;
const ALTURA_NOTA = 0.42;
const PARTICULAS = 360;
const DOURADO = "#ffd84a";

/** Sol à esquerda, como quem toca vê o violino. */
const xDaCorda = (k: number) => (k - 1.5) * LARGURA_CORDA;

/** Distância por segundo de música: a nota curta precisa caber o número do dedo. */
export function ritmoDaPista(x: Execucao): number {
  const duracoes = x.notas.map((n) => n.fim - n.inicio).sort((a, b) => a - b);
  const curta = duracoes[Math.floor(duracoes.length / 10)] ?? 1;
  return Math.min(Math.max(2.4 / curta, 5), 22);
}

export const cordaDaNota = (n: Execucao["notas"][number]) => {
  const d = n.digitada?.digitacao;
  // Sem digitação: a aguda demais fica na corda Mi; a grave demais, na Sol.
  return d ? CORDAS.findIndex((c) => c.id === d.corda) : n.midi > 76 ? 3 : 0;
};

/** Cartaz com o dedo, a posição da mão e o nome da nota. */
function cartaz(texto: string, menor: string, cor: string, canto: string): CanvasTexture {
  const tela = document.createElement("canvas");
  tela.width = tela.height = 160;
  const g = tela.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.strokeStyle = "#04060f";
  const escrever = (t: string, x: number, y: number, corpo: number, peso: number) => {
    g.font = `${peso} ${corpo}px "Segoe UI", system-ui, sans-serif`;
    g.lineWidth = corpo / 5;
    g.strokeText(t, x, y);
    g.fillText(t, x, y);
  };
  g.fillStyle = cor;
  escrever(texto, 80, menor ? 62 : 80, 92, 800);
  if (menor) escrever(menor, 80, 132, 34, 700);
  if (canto) {
    g.fillStyle = DOURADO;
    escrever(canto, 134, 26, 34, 800);
  }
  const t = new CanvasTexture(tela);
  t.colorSpace = SRGBColorSpace;
  return t;
}

interface Bloco { grupo: Group; corpo: Mesh<BufferGeometry, MeshStandardMaterial>; placa: Sprite }
interface Particula { vida: number; v: Vector3 }

export class Cena {
  private render: WebGLRenderer;
  private cena = new Scene();
  private camera = new PerspectiveCamera(50, 1, 0.1, 120);
  private blocos = new Map<number, Bloco>();
  private livres: Bloco[] = [];
  private geometrias = new Map<number, BufferGeometry>();
  private cartazes = new Map<string, CanvasTexture>();
  private barras: { linha: Mesh; numero: Sprite; arco: Mesh<TorusGeometry, MeshBasicMaterial> }[] = [];
  private ambiente;
  private formaDoArco: TorusGeometry;
  private aneis: Mesh<RingGeometry, MeshBasicMaterial>[] = [];
  private cordas: Mesh<CylinderGeometry, MeshBasicMaterial>[] = [];
  private bordas: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  private trecho: Mesh;
  private pontos: Points<BufferGeometry, PointsMaterial>;
  private particulas: Particula[] = [];
  private proxima = 0;
  private pulso = [0, 0, 0, 0];
  private ritmo: number;
  private ultimoTempo = 0;
  /** Notas já festejadas, para cada acerto brilhar uma vez só. */
  private festejadas = new Map<number, number>();
  private balanco = { x: 0, y: 0, alvoX: 0, alvoY: 0 };
  private relogio = performance.now();
  private tamanho = "";

  constructor(tela: HTMLCanvasElement, private x: Execucao, private leve: boolean) {
    this.render = new WebGLRenderer({ canvas: tela, alpha: true, antialias: !leve, powerPreference: "high-performance" });
    this.ritmo = ritmoDaPista(x);
    const { cena } = this;
    // Reflexos de estúdio: as notas parecem peças polidas, não papel.
    const gerador = new PMREMGenerator(this.render);
    this.ambiente = gerador.fromScene(new RoomEnvironment(), 0.03);
    gerador.dispose();
    cena.environment = this.ambiente.texture;
    cena.environmentIntensity = 0.75;
    this.formaDoArco = new TorusGeometry(LARGURA / 2 + 0.35, 0.075, 8, leve ? 32 : 64, Math.PI);
    cena.fog = new Fog("#0b0a1e", HORIZONTE * 0.55, HORIZONTE);
    // Luz baixa e de frente: a face da frente brilha e o topo fica mais escuro, dando volume.
    cena.add(new AmbientLight("#ffffff", 0.9));
    const luz = new DirectionalLight("#ffffff", 3.4);
    luz.position.set(-3, 3.5, 9);
    cena.add(luz);

    const chao = (largura: number, cor: string, opacidade: number, y: number) => {
      const m = new Mesh(new PlaneGeometry(largura, HORIZONTE + FRENTE), new MeshBasicMaterial({
        color: cor, transparent: true, opacity: opacidade, depthWrite: false,
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, y, (FRENTE - HORIZONTE) / 2);
      cena.add(m);
      return m;
    };
    chao(LARGURA, "#0a0c22", 0.82, -0.02);
    CORDAS.forEach((c, k) => {
      const facho = chao(LARGURA_CORDA * 0.92, COR_CORDA[c.id], 0.07, -0.01);
      facho.position.x = xDaCorda(k);
      const corda = new Mesh(new CylinderGeometry(0.07 - k * 0.012, 0.07 - k * 0.012, HORIZONTE + FRENTE, 8),
        new MeshBasicMaterial({ color: COR_CORDA[c.id] }));
      corda.rotation.x = Math.PI / 2;
      corda.position.set(xDaCorda(k), 0.03, (FRENTE - HORIZONTE) / 2);
      this.cordas.push(corda);
      const anel = new Mesh(new RingGeometry(0.62, 0.78, 40), new MeshBasicMaterial({
        color: COR_CORDA[c.id], transparent: true, depthWrite: false,
      }));
      anel.rotation.x = -Math.PI / 2;
      anel.position.set(xDaCorda(k), 0.05, 0);
      this.aneis.push(anel);
      const nome = this.novaPlaca(this.pegarCartaz(c.nome, "", COR_CORDA[c.id], ""));
      nome.scale.setScalar(0.95);
      nome.position.set(xDaCorda(k), 0.3, 1.7);
      nome.renderOrder = 5000;
      cena.add(corda, anel, nome);
    });
    for (const lado of [-1, 1]) {
      const borda = new Mesh(new CylinderGeometry(0.06, 0.06, HORIZONTE + FRENTE, 8), new MeshBasicMaterial({ color: "#6f5bff" }));
      borda.rotation.x = Math.PI / 2;
      borda.position.set((lado * LARGURA) / 2, 0.05, (FRENTE - HORIZONTE) / 2);
      this.bordas.push(borda);
      cena.add(borda);
    }
    const linha = new Mesh(new PlaneGeometry(LARGURA, 0.1), new MeshBasicMaterial({ color: "#ffffff" }));
    linha.rotation.x = -Math.PI / 2;
    linha.position.y = 0.04;
    cena.add(linha);

    this.trecho = new Mesh(new PlaneGeometry(LARGURA, 1), new MeshBasicMaterial({
      color: "#ffffff", transparent: true, opacity: 0.07, depthWrite: false,
    }));
    this.trecho.rotation.x = -Math.PI / 2;
    cena.add(this.trecho);

    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(PARTICULAS * 3).fill(-999), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(PARTICULAS * 3), 3));
    this.pontos = new Points(g, new PointsMaterial({
      size: 0.32, map: this.brilho(), vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    this.pontos.frustumCulled = false;
    cena.add(this.pontos);
    this.particulas = Array.from({ length: PARTICULAS }, () => ({ vida: 0, v: new Vector3() }));
  }

  /** Bolinha de luz com borda suave. */
  private brilho() {
    const tela = document.createElement("canvas");
    tela.width = tela.height = 32;
    const g = tela.getContext("2d")!;
    const luz = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    luz.addColorStop(0, "#ffffff");
    luz.addColorStop(0.35, "rgb(255 255 255 / 0.7)");
    luz.addColorStop(1, "transparent");
    g.fillStyle = luz;
    g.fillRect(0, 0, 32, 32);
    const t = new CanvasTexture(tela);
    this.cartazes.set("brilho", t);
    return t;
  }

  /** Inclinação de leve conforme o ponteiro, de -1 a 1. */
  apontar(x: number, y: number) {
    this.balanco.alvoX = x;
    this.balanco.alvoY = y;
  }

  /** Se ainda há movimento próprio, mesmo com a música parada. */
  get animando() {
    const b = this.balanco;
    return this.particulas.some((p) => p.vida > 0) || this.pulso.some((v) => v > 0.01)
      || Math.abs(b.alvoX - b.x) + Math.abs(b.alvoY - b.y) > 0.005;
  }

  private novaPlaca(textura: CanvasTexture) {
    return new Sprite(new SpriteMaterial({ map: textura, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  }

  private pegarCartaz(texto: string, menor: string, cor: string, canto: string) {
    const chave = [texto, menor, cor, canto].join("|");
    let t = this.cartazes.get(chave);
    if (!t) this.cartazes.set(chave, t = cartaz(texto, menor, cor, canto));
    return t;
  }

  private pegarGeometria(comprimento: number) {
    const c = Math.max(0.3, Math.round(comprimento * 10) / 10);
    let g = this.geometrias.get(c);
    if (!g) {
      const raio = Math.min(0.14, c / 3);
      this.geometrias.set(c, g = new RoundedBoxGeometry(LARGURA_CORDA * 0.7, ALTURA_NOTA, c, this.leve ? 1 : 3, raio));
      // O fim da nota fica na origem do bloco: alongar não a tira do tempo.
      g.translate(0, ALTURA_NOTA / 2, -c / 2);
    }
    return g;
  }

  private pegarBloco(k: number): Bloco {
    let b = this.blocos.get(k);
    if (b) return b;
    b = this.livres.pop();
    if (!b) {
      const corpo = new Mesh<BufferGeometry, MeshStandardMaterial>(this.pegarGeometria(1),
        new MeshStandardMaterial({ roughness: 0.16, metalness: 0.3, transparent: true }));
      const placa = this.novaPlaca(this.pegarCartaz("?", "", "#ffffff", ""));
      const grupo = new Group();
      grupo.add(corpo, placa);
      this.cena.add(grupo);
      b = { corpo, placa, grupo };
    }
    b.grupo.visible = true;
    this.blocos.set(k, b);
    return b;
  }

  private estourar(corda: number, cor: string, quantas: number, forca: number) {
    const posicoes = this.pontos.geometry.getAttribute("position");
    const cores = this.pontos.geometry.getAttribute("color");
    const c = new Color(cor);
    for (let i = 0; i < (this.leve ? quantas / 2 : quantas); i++) {
      const k = this.proxima++ % PARTICULAS;
      const giro = Math.random() * 2 * Math.PI;
      const p = this.particulas[k]!;
      p.vida = 0.5 + Math.random() * 0.5;
      p.v.set(Math.cos(giro) * forca * (0.4 + Math.random()), forca * (1 + Math.random() * 1.6),
        Math.sin(giro) * forca * (0.4 + Math.random()));
      posicoes.setXYZ(k, xDaCorda(corda), 0.3, 0);
      cores.setXYZ(k, c.r, c.g, c.b);
    }
    cores.needsUpdate = true;
  }

  private enquadrar(largura: number, altura: number) {
    const dpr = Math.min(devicePixelRatio || 1, this.leve ? 1.5 : 2);
    const chave = `${largura}x${altura}x${dpr}`;
    if (chave === this.tamanho) return;
    this.tamanho = chave;
    this.render.setPixelRatio(dpr);
    this.render.setSize(largura, altura, false);
    this.camera.aspect = largura / altura;
    this.camera.updateProjectionMatrix();
  }

  private moverCamera(q: Quadro3D, dt: number) {
    const b = this.balanco;
    const passo = Math.min(1, dt * 4);
    b.x += ((q.efeitos ? b.alvoX : 0) - b.x) * passo;
    b.y += ((q.efeitos ? b.alvoY : 0) - b.y) * passo;
    // Afasta até as quatro cordas caberem na linha, em qualquer formato de tela.
    const { aspect, fov } = this.camera;
    const cabe = (LARGURA + 1.8) / (2 * Math.tan((fov * Math.PI) / 360) * aspect);
    const distancia = Math.max(q.grande ? 7 : 8.2, cabe);
    const angulo = aspect < 1 ? 0.8 : 0.66;
    this.camera.position.set(b.x * 1.1, Math.sin(angulo) * distancia + 0.6 - b.y * 0.4, Math.cos(angulo) * distancia);
    this.camera.lookAt(b.x * 0.3, 0, aspect < 1 ? -3.5 : -2.6);
  }

  desenhar(q: Quadro3D) {
    const agora = performance.now();
    const dt = Math.min(0.05, (agora - this.relogio) / 1000);
    this.relogio = agora;
    const { x, ritmo } = this;
    this.enquadrar(q.largura, q.altura);
    this.moverCamera(q, dt);
    const z = (t: number) => (q.tempo - t) * ritmo;

    // Voltou no tempo ou nova gravação: os acertos podem brilhar de novo.
    if (!q.notas) this.festejadas.clear();
    const andou = q.tempo - this.ultimoTempo;
    const tocando = andou > 0 && andou < 0.3 && q.contagem === null;

    const usados = new Set<number>();
    const inicio = Math.max(0, indiceEm(x.notas, q.tempo - FRENTE / ritmo) - 1);
    for (let k = inicio; k < x.notas.length; k++) {
      const n = x.notas[k]!;
      if (z(n.inicio) < -HORIZONTE) break;
      if (z(n.fim) > FRENTE) continue;
      usados.add(k);
      const corda = cordaDaNota(n);
      const ativa = q.contagem === null
        && (q.atual !== null ? q.atual === k : n.inicio <= q.tempo + 1e-6 && n.fim > q.tempo);
      const passou = n.fim <= q.tempo && !ativa;
      this.montar(this.pegarBloco(k), n, k, { ativa, passou, corda, z, q, veredito: q.notas?.get(k) ?? null });
      if (tocando && n.inicio > this.ultimoTempo && n.inicio <= q.tempo) {
        this.pulso[corda] = 1;
        // Gravando, só o acerto medido solta faísca forte.
        if (q.efeitos) this.estourar(corda, COR_CORDA[CORDAS[corda]!.id], q.notas ? 5 : 14, 2);
      }
    }
    for (const [k, b] of this.blocos) {
      if (usados.has(k)) continue;
      b.grupo.visible = false;
      this.blocos.delete(k);
      this.livres.push(b);
    }
    if (tocando && q.notas)
      for (const [k, v] of q.notas) {
        if (v.situacao !== "certa" || this.festejadas.get(k) === v.inicio) continue;
        const nova = Math.abs(q.tempo - x.notas[k]!.fim) < 1.5;
        this.festejadas.set(k, v.inicio);
        if (nova && q.efeitos) this.estourar(cordaDaNota(x.notas[k]!), DOURADO, 26, 3.2);
      }
    this.ultimoTempo = q.tempo;

    this.colocarBarras(z);
    this.trecho.visible = !!q.loop;
    if (q.loop) {
      const a = Math.max(-HORIZONTE, z(q.loop.fim));
      const b = Math.min(FRENTE, z(q.loop.inicio));
      this.trecho.visible = b > a;
      this.trecho.scale.y = Math.max(0.01, b - a);
      this.trecho.position.set(0, 0.01, (a + b) / 2);
    }
    this.aneis.forEach((anel, k) => {
      this.pulso[k]! *= Math.exp(-dt * 6);
      anel.scale.setScalar(1 + (q.efeitos ? this.pulso[k]! * 0.7 : 0));
      anel.material.opacity = 0.55 + 0.45 * this.pulso[k]!;
      const corda = this.cordas[k]!;
      // A corda treme quando a nota chega.
      corda.position.y = 0.03 + (q.efeitos ? Math.sin(agora / 12) * 0.05 * this.pulso[k]! : 0);
    });
    // As bordas esquentam com a sequência de acertos.
    const calor = Math.min(1, q.sequencia / 20);
    for (const b of this.bordas) {
      b.material.color.set("#6f5bff").lerp(new Color(DOURADO), calor);
      b.scale.set(1 + calor * 1.2, 1, 1 + calor * 1.2);
    }
    this.moverParticulas(dt);
    this.render.render(this.cena, this.camera);
  }

  private montar(b: Bloco, n: Execucao["notas"][number], k: number, o: {
    ativa: boolean; passou: boolean; corda: number; z: (t: number) => number; q: Quadro3D;
    veredito: { situacao: keyof typeof SITUACOES } | null;
  }) {
    const d = n.digitada?.digitacao ?? null;
    const julgada = o.passou && o.veredito ? SITUACOES[o.veredito.situacao] : null;
    const cor = julgada?.cor ?? (d ? COR_CORDA[d.corda] : COR_PROBLEMA);
    const comprimento = (n.fim - n.inicio) * this.ritmo - 0.28;
    const { corpo, placa, grupo } = b;
    corpo.geometry = this.pegarGeometria(comprimento);
    const frente = o.z(n.inicio);
    const sobe = o.ativa && o.q.efeitos ? 0.12 : 0;
    grupo.position.set(xDaCorda(o.corda), 0.06 + sobe, frente);
    corpo.material.color.set(cor).multiplyScalar(0.62);
    corpo.material.emissive.set(cor);
    corpo.material.emissiveIntensity = o.ativa ? 0.75 : 0.06;
    // Aparece aos poucos no horizonte e apaga depois de tocada.
    const longe = Math.min(1, Math.max(0, (HORIZONTE + frente) / 8));
    corpo.material.opacity = longe * (julgada ? 0.8 : o.passou ? 0.25 : 0.94);
    // Longe, só o dedo: o nome viraria um borrão sobre a nota de trás.
    const nome = !julgada && frente > -9 && comprimento > 1.6 ? nomeAltura(n.altura) : "";
    const dedo = julgada ? julgada.sinal : n.digitada ? textoDedo(n.digitada) : "?";
    placa.material.map = this.pegarCartaz(dedo, nome,
      julgada?.cor ?? "#ffffff", !julgada && d && d.posicao > 1 ? `${d.posicao}ª` : "");
    placa.material.opacity = longe * (o.passou && !julgada ? 0.35 : 1);
    // O número anda com a nota, mas espera logo depois da linha enquanto ela soa.
    const recuo = Math.min(0.5, comprimento / 2);
    placa.position.set(0, ALTURA_NOTA + 0.42, o.ativa ? Math.min(frente - recuo, 0.6) - frente : -recuo);
    placa.scale.setScalar((o.q.grande ? 1.8 : 1.4) * (o.passou ? 0.65 : 1));
    // Sempre por cima dos blocos; entre as placas, a mais próxima na frente.
    placa.renderOrder = 4000 - (k % 3000);
  }

  private colocarBarras(z: (t: number) => number) {
    const visiveis = this.x.compassos.map((c, k) => ({ k, z: z(c.inicio) }))
      .filter((c) => c.z > -HORIZONTE && c.z < FRENTE - 0.5);
    while (this.barras.length < visiveis.length) {
      const linha = new Mesh(new PlaneGeometry(LARGURA, 0.05),
        new MeshBasicMaterial({ color: "#dfe3ff", transparent: true, opacity: 0.45 }));
      linha.rotation.x = -Math.PI / 2;
      const numero = this.novaPlaca(this.pegarCartaz("1", "", "#aab1d6", ""));
      numero.scale.setScalar(0.8);
      // Um arco por compasso: atravessá-los dá a sensação de velocidade.
      const arco = new Mesh(this.formaDoArco, new MeshBasicMaterial({
        color: "#8f7bff", transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false,
      }));
      this.cena.add(linha, numero, arco);
      this.barras.push({ linha, numero, arco });
    }
    this.barras.forEach(({ linha, numero, arco }, i) => {
      const v = visiveis[i];
      linha.visible = numero.visible = arco.visible = !!v;
      if (!v) return;
      linha.position.set(0, 0.02, v.z);
      arco.position.set(0, 0, v.z);
      // Some antes de chegar à linha: nada cobre as notas que se tocam agora.
      arco.material.opacity = 0.95 * Math.min(1, Math.max(0, (HORIZONTE + v.z) / 14)) * Math.min(1, Math.max(0, (-5 - v.z) / 7));
      numero.position.set(-LARGURA / 2 + 0.3, 0.3, v.z);
      numero.material.map = this.pegarCartaz(String(v.k + 1), "", "#aab1d6", "");
      numero.material.opacity = Math.min(1, Math.max(0, (HORIZONTE + v.z) / 12));
    });
  }

  private moverParticulas(dt: number) {
    const posicoes = this.pontos.geometry.getAttribute("position");
    this.particulas.forEach((p, k) => {
      if (p.vida <= 0) return;
      p.vida -= dt;
      p.v.y -= 9 * dt;
      if (p.vida <= 0) posicoes.setXYZ(k, 0, -999, 0);
      else posicoes.setXYZ(k, posicoes.getX(k) + p.v.x * dt, posicoes.getY(k) + p.v.y * dt, posicoes.getZ(k) + p.v.z * dt);
    });
    posicoes.needsUpdate = true;
  }

  fechar() {
    this.cena.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      for (const x of [m.material].flat()) x?.dispose();
    });
    for (const b of this.livres) b.corpo.material.dispose();
    for (const g of this.geometrias.values()) g.dispose();
    for (const t of this.cartazes.values()) t.dispose();
    this.formaDoArco.dispose();
    this.ambiente.dispose();
    this.render.dispose();
  }

}
