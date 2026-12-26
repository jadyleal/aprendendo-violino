import { useEffect, useRef } from "react";

const DURACAO_MS = 620;
const RISCOS = 150;

/** Salto no espaço ao trocar de tela: as estrelas esticam do centro para fora. */
export function Salto({ rota }: { rota: string }) {
  const tela = useRef<HTMLCanvasElement>(null);
  const primeira = useRef(rota);
  useEffect(() => {
    if (primeira.current === rota) return;
    primeira.current = rota;
    const c = tela.current;
    const g = document.documentElement.hasAttribute("data-calmo") ? null : c?.getContext("2d");
    if (!c || !g) return;
    c.width = innerWidth;
    c.height = innerHeight;
    const longe = Math.hypot(c.width, c.height) / 2;
    const riscos = Array.from({ length: RISCOS }, () => ({
      angulo: Math.random() * 2 * Math.PI, inicio: 0.08 + Math.random() * 0.7,
      cor: ["#ffffff", "#9fc6ff", "#d3a8ff", "#ffc995"][Math.floor(Math.random() * 4)]!,
      largura: 0.8 + Math.random() * 2,
    }));
    const comeco = performance.now();
    let pedido = 0;
    const quadro = () => {
      const t = (performance.now() - comeco) / DURACAO_MS;
      g.clearRect(0, 0, c.width, c.height);
      if (t >= 1) return;
      pedido = requestAnimationFrame(quadro);
      g.lineCap = "round";
      for (const r of riscos) {
        const frente = (r.inicio + t * t * 1.3) * longe;
        const cauda = (r.inicio + Math.max(0, t - 0.35) ** 2 * 1.3) * longe;
        g.globalAlpha = Math.sin(Math.PI * t) * 0.9;
        g.strokeStyle = r.cor;
        g.lineWidth = r.largura;
        g.beginPath();
        g.moveTo(c.width / 2 + Math.cos(r.angulo) * cauda, c.height / 2 + Math.sin(r.angulo) * cauda);
        g.lineTo(c.width / 2 + Math.cos(r.angulo) * frente, c.height / 2 + Math.sin(r.angulo) * frente);
        g.stroke();
      }
    };
    pedido = requestAnimationFrame(quadro);
    return () => {
      cancelAnimationFrame(pedido);
      g.clearRect(0, 0, c.width, c.height);
    };
  }, [rota]);
  return <canvas ref={tela} className="salto" aria-hidden="true" />;
}
