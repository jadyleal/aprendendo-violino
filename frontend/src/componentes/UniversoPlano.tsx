import { useEffect, useRef } from "react";

const LADO = 700;
/** Do fundo para a frente: mais estrelas e menores ao longe. */
const CAMADAS = [
  { estrelas: 130, raio: 0.7, brilho: 0.45 },
  { estrelas: 55, raio: 1.1, brilho: 0.6 },
  { estrelas: 18, raio: 1.6, brilho: 0.8 },
];
const CORES = ["#ffffff", "#cfe0ff", "#e6d4ff", "#ffe6c9"];

/** Ladrilho com estrelas sorteadas, que se repete sem emenda. */
function ladrilho({ estrelas, raio, brilho }: (typeof CAMADAS)[number]): string | null {
  const tela = document.createElement("canvas");
  tela.width = tela.height = LADO;
  const g = tela.getContext("2d");
  if (!g) return null;
  for (let k = 0; k < estrelas; k++) {
    const r = raio * (0.6 + Math.random() * 0.8);
    const lugar = () => r * 4 + Math.random() * (LADO - r * 8);
    const [x, y] = [lugar(), lugar()];
    const cor = CORES[Math.floor(Math.random() * CORES.length)]!;
    g.globalAlpha = brilho * (0.4 + Math.random() * 0.6);
    g.shadowColor = cor;
    g.shadowBlur = r * 3;
    g.fillStyle = cor;
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
  }
  return `url(${tela.toDataURL()})`;
}

/** Fundo sem WebGL, ou enquanto o 3D carrega: estrelas desenhadas uma vez e movidas só pelo CSS. */
export function UniversoPlano() {
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    CAMADAS.forEach((c, k) => {
      const fundo = ladrilho(c);
      const camada = area.current?.querySelectorAll<HTMLElement>(".estrelas")[k];
      if (fundo && camada) camada.style.backgroundImage = fundo;
    });
  }, []);
  return (
    <div ref={area} className="universo" aria-hidden="true">
      <div className="nebulosa" />
      <div className="nebulosa segunda" />
      {CAMADAS.map((_, k) => <div key={k} className="estrelas" />)}
      <div className="cadente" />
    </div>
  );
}
