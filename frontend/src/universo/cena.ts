/** O universo atrás de todas as telas: um só desenho, com a câmera viajando de um cenário a outro. */

import {
  AmbientLight, Color, DirectionalLight, HalfFloatType, PMREMGenerator, PerspectiveCamera, Scene, Vector2,
  WebGLRenderTarget, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { type Cenario, MEIO_CAMPO, esferaNaDirecao, noEspaco } from "./cenario";
import { Ceu, type Clima, criarClima } from "./ceu";
import {
  type Objeto, type ObjetoPlaneta, RAIO_PLANETA, type Tempo, criarCravelhas, criarCristais, criarEstrela, criarOficina,
  criarPlanetaDaMusica, criarPortal, criarVoluta, ir,
} from "./objetos";

/** Distância da câmera ao objeto do cenário. */
const LONGE = 12;
const CAMPO = (MEIO_CAMPO * 360) / Math.PI;
const SALTO_S = 0.95;
/** Quadro acima disto, em média, é lento: baixa a qualidade. */
const LENTO_S = 0.024;

const CLIMAS: Record<Exclude<Cenario["tipo"], "planeta">, Clima> = {
  ceu: criarClima("#050614", "#3d2b94", "#0e5c90", "#c85a9c"),
  portal: criarClima("#03080f", "#0b5c6b", "#1c3d92", "#4fd6cb"),
  oficina: criarClima("#0c0509", "#8f3c16", "#4b2068", "#ffa65a"),
  cristais: criarClima("#030c10", "#0d6b56", "#16498c", "#74f0bb"),
  cravelhas: criarClima("#070510", "#54259a", "#8a3a1c", "#ffb86a"),
  voluta: criarClima("#0a0610", "#4a2a9a", "#7a4312", "#ffc878"),
  estrela: criarClima("#050713", "#2a3d9e", "#74501a", "#ffcf80"),
};

export interface Pedido {
  cenario: Cenario;
  /** Lugar reservado na tela, em pixels da janela. */
  lugar: { x: number; y: number; w: number; h: number } | null;
  /** Ponteiro, de -1 a 1. */
  ponteiro: { x: number; y: number };
  rolagem: number;
  calmo: boolean;
}

interface EmCena { pronto: boolean; tipo: Cenario["tipo"]; objeto: Objeto; pedido: Cenario; chegada: number; saida: number; medida: { x: number; y: number; w: number; h: number } | null }

const suave = (t: number) => 1 - (1 - t) ** 3;

export class CenaUniverso {
  private render: WebGLRenderer;
  private cena = new Scene();
  private camera = new PerspectiveCamera(CAMPO, 1, 0.1, 900);
  private ceu: Ceu;
  private ambiente;
  private compositor: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private emCena: EmCena[] = [];
  private climaDoPlaneta = { matiz: -1, clima: CLIMAS.ceu };
  private olhar = { x: 0, y: 0 };
  private salto = SALTO_S;
  private pouso = 0;
  private relogio = performance.now();
  private s = 0;
  private media = 0.012;
  private esperaDaMedia = 0;
  private tamanho = "";
  /** 2: com brilho difuso; 1: sem; 0: também com menos pixels. */
  qualidade: 0 | 1 | 2;

  constructor(tela: HTMLCanvasElement, private leve: boolean) {
    this.qualidade = leve ? 1 : 2;
    this.render = new WebGLRenderer({ canvas: tela, antialias: true, powerPreference: "high-performance" });
    const gerador = new PMREMGenerator(this.render);
    this.ambiente = gerador.fromScene(new RoomEnvironment(), 0.04);
    gerador.dispose();
    this.cena.environment = this.ambiente.texture;
    this.cena.environmentIntensity = 0.45;
    this.cena.add(new AmbientLight("#aab4ff", 0.3));
    for (const [cor, forca, x, y, z] of [
      ["#fff0d8", 2.4, -0.5, 0.8, 1], ["#7b5cff", 2, -1, -0.2, -0.6], ["#3aa0ff", 1.5, 1, 0.1, -0.5],
    ] as const) {
      const l = new DirectionalLight(cor, forca);
      l.position.set(x, y, z);
      this.cena.add(l);
    }
    this.ceu = new Ceu(this.render, this.cena, leve);
  }

  saltar() {
    this.salto = 0;
  }

  private nascer(c: Cenario): Objeto | null {
    switch (c.tipo) {
      case "ceu": return null;
      case "portal": return criarPortal(this.leve) as Objeto;
      case "oficina": return criarOficina(this.leve) as Objeto;
      case "cristais": return criarCristais() as Objeto;
      case "planeta": return criarPlanetaDaMusica(c, this.leve) as Objeto;
      case "cravelhas": return criarCravelhas(this.leve) as Objeto;
      case "voluta": return criarVoluta(this.leve) as Objeto;
      case "estrela": return criarEstrela() as Objeto;
    }
  }

  private climaDe(c: Cenario): Clima {
    if (c.tipo !== "planeta") return CLIMAS[c.tipo];
    if (this.climaDoPlaneta.matiz !== c.matiz) {
      const cor = (dm: number, s: number, l: number) => `#${new Color().setHSL((c.matiz + dm + 1) % 1, s, l).getHexString()}`;
      this.climaDoPlaneta = {
        matiz: c.matiz, clima: criarClima(cor(0.02, 0.6, 0.045), cor(0.06, 0.6, 0.34), cor(-0.1, 0.65, 0.3), cor(-0.16, 0.75, 0.62)),
      };
    }
    return this.climaDoPlaneta.clima;
  }

  /** Troca o cenário: o antigo passa pela câmera e o novo vem do fundo. */
  private trocar(c: Cenario) {
    const atual = this.emCena.find((e) => !e.saida);
    const mesmo = atual && atual.tipo === c.tipo
      && (c.tipo !== "planeta" || (atual.objeto as unknown as ObjetoPlaneta).id === c.id);
    if (mesmo) {
      atual.pedido = c;
      return;
    }
    if (atual) atual.saida = 0.0001;
    const objeto = this.nascer(c);
    if (!objeto) return;
    const novo: EmCena = { pronto: false, tipo: c.tipo, objeto, pedido: c, chegada: 0, saida: 0, medida: null };
    this.emCena.push(novo);
    // A placa prepara os materiais em paralelo; o objeto só entra quando não vai travar a tela.
    this.render.setRenderTarget(this.compositor?.renderTarget1 ?? null);
    const preparo = this.render.compileAsync(objeto.grupo, this.camera, this.cena);
    this.render.setRenderTarget(null);
    preparo.catch(() => undefined).then(() => {
      if (!this.emCena.includes(novo)) return;
      novo.pronto = true;
      this.cena.add(objeto.grupo);
    });
  }

  private colocar(e: EmCena, p: Pedido, largura: number, altura: number, t: Tempo) {
    e.chegada = t.calmo ? 1 : Math.min(1, e.chegada + t.dt / 1.25);
    if (e.saida) e.saida = t.calmo ? 1 : Math.min(1, e.saida + t.dt / 0.55);
    const [vem, vai] = [1 - suave(e.chegada), e.saida ** 2];
    const { grupo } = e.objeto;
    if (e.pedido.tipo === "planeta") {
      const emPe = altura > largura;
      const angulo = (px: number) => Math.atan((px / (altura / 2)) * Math.tan(MEIO_CAMPO));
      this.pouso = ir(this.pouso, e.pedido.pouso ? 1 : 0, 2.2, t);
      const k = this.pouso * this.pouso * (3 - 2 * this.pouso);
      const mistura = (a: number, b: number) => a + (b - a) * k;
      // Em órbita: ao lado do título. No pouso: a borda vira o horizonte da pista.
      const horizonte = angulo(altura / 2 - (p.lugar?.y ?? altura * 0.3) - altura * 0.015);
      const abertura = mistura(angulo(emPe ? largura * 0.42 : altura * 0.4), 1.02);
      const lado = mistura(angulo((emPe ? 0.34 : 0.33) * largura), 0);
      const cima = mistura(angulo(altura * (emPe ? 0.4 : 0.27) + p.rolagem * 0.35), horizonte - 1.02);
      const o = esferaNaDirecao(lado, cima, abertura, RAIO_PLANETA);
      const longe = 1 + vem * 3.5 + vai * 5;
      grupo.position.set(o.x * longe, o.y * longe, o.z * longe);
      e.objeto.atualizar(e.pedido, t, 0, 0);
      return;
    }
    // Quem sai fica onde estava: o lugar já é da tela nova.
    if (!e.saida) {
      const reserva = e.tipo === "estrela"
        ? { x: largura * 0.5 - altura * 0.13, y: -altura * 0.07 - p.rolagem * 0.6, w: altura * 0.26, h: altura * 0.26 } : p.lugar;
      if (reserva) e.medida = noEspaco(reserva, largura, altura, LONGE);
    }
    grupo.visible = e.medida !== null;
    if (!e.medida) return;
    grupo.position.set(e.medida.x * (1 + vai), e.medida.y * (1 + vai), -LONGE - vem * 60 + vai * (LONGE + 6));
    e.objeto.atualizar(e.pedido, t, e.medida.w, e.medida.h);
  }

  private dimensionar(largura: number, altura: number) {
    const teto = this.qualidade === 2 ? 1.75 : this.qualidade === 1 ? 1.25 : 0.8;
    const dpr = Math.min(devicePixelRatio || 1, teto);
    const chave = `${largura}x${altura}x${dpr}x${this.qualidade}`;
    if (chave === this.tamanho) return;
    this.tamanho = chave;
    this.render.setPixelRatio(dpr);
    this.render.setSize(largura, altura, false);
    this.camera.aspect = largura / altura;
    if (this.qualidade < 2) {
      this.compositor?.dispose();
      this.bloom?.dispose();
      this.compositor = this.bloom = null;
      return;
    }
    if (!this.compositor) {
      const alvo = new WebGLRenderTarget(largura, altura, { type: HalfFloatType, samples: 4 });
      this.compositor = new EffectComposer(this.render, alvo);
      this.bloom = new UnrealBloomPass(new Vector2(largura, altura), 0.55, 0.65, 0.82);
      this.compositor.addPass(new RenderPass(this.cena, this.camera));
      this.compositor.addPass(this.bloom);
      this.compositor.addPass(new OutputPass());
    }
    this.compositor.setPixelRatio(dpr);
    this.compositor.setSize(largura, altura);
  }

  desenhar(largura: number, altura: number, p: Pedido) {
    const agora = performance.now();
    const passou = (agora - this.relogio) / 1000;
    this.relogio = agora;
    const t: Tempo = { dt: Math.min(0.05, passou), s: 0, calmo: p.calmo };
    if (!p.calmo) this.s += t.dt;
    t.s = p.calmo ? 0 : this.s;
    this.medir(passou, p.calmo);
    this.dimensionar(largura, altura);

    this.trocar(p.cenario);
    this.salto = p.calmo ? SALTO_S : Math.min(SALTO_S, this.salto + t.dt);
    const impulso = Math.sin(Math.PI * Math.min(1, this.salto / SALTO_S)) ** 2;
    const andando = p.cenario.tipo === "planeta" && p.cenario.pouso && p.cenario.andando;
    const firme = p.cenario.tipo === "planeta" && p.cenario.pouso ? 0.35 : 1;
    this.olhar.x = ir(this.olhar.x, p.calmo ? 0 : p.ponteiro.x * firme + 0.12 * Math.sin(t.s * 0.21), 2.6, t);
    this.olhar.y = ir(this.olhar.y, p.calmo ? 0 : p.ponteiro.y * firme + 0.1 * Math.sin(t.s * 0.17 + 2), 2.6, t);
    this.ceu.mover(this.climaDe(p.cenario), p.calmo ? 1 : 1 - Math.exp(-t.dt * 2.4), this.olhar.x, this.olhar.y - p.rolagem / altura * 0.4,
      largura / altura, p.calmo ? 0 : 0.7 + (andando ? 7 : 0) + 130 * impulso, t.dt, altura / 860 * this.render.getPixelRatio());

    this.camera.fov = CAMPO + 16 * impulso;
    this.camera.position.set(this.olhar.x * 0.75, -this.olhar.y * 0.45, 0);
    this.camera.rotation.set(0, 0, 0);
    this.camera.lookAt(0, 0, -LONGE);
    this.camera.rotation.z += -this.olhar.x * 0.012 + impulso * 0.05;
    this.camera.updateProjectionMatrix();

    for (const e of this.emCena) {
      if (e.pronto) this.colocar(e, p, largura, altura, t);
      else if (e.saida) e.saida = 1;
    }
    for (const e of this.emCena.filter((x) => x.saida >= 1)) {
      this.cena.remove(e.objeto.grupo);
      e.objeto.liberar();
      if (e.tipo === "planeta") this.pouso = 0;
    }
    this.emCena = this.emCena.filter((e) => e.saida < 1);
    if (this.compositor) this.compositor.render(t.dt);
    else this.render.render(this.cena, this.camera);
  }

  /** Placa fraca: tira efeitos em vez de engasgar. Só piora, para não ficar oscilando. */
  private medir(passou: number, calmo: boolean) {
    if (calmo) return;
    // Com teto: um engasgo isolado, ou a volta de uma janela escondida, não conta como placa lenta.
    const quadro = Math.min(passou, 0.12);
    this.media += (quadro - this.media) * 0.03;
    this.esperaDaMedia += quadro;
    if (this.esperaDaMedia < 3 || this.media < LENTO_S || this.qualidade === 0) return;
    this.qualidade--;
    this.esperaDaMedia = 0;
    this.media = 0.012;
  }

  /** Ainda chegando ou saindo: com as animações desligadas, dispensa novos quadros. */
  get quieta() {
    return this.emCena.every((e) => e.chegada === 1 && !e.saida);
  }

  fechar() {
    for (const e of this.emCena) e.objeto.liberar();
    this.ceu.liberar();
    this.compositor?.dispose();
    this.bloom?.dispose();
    this.ambiente.dispose();
    this.render.dispose();
  }
}
