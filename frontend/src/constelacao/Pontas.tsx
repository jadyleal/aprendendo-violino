import { META } from "./pontos";

const ponto = (raio: number, graus: number) => {
  const a = ((graus - 90) * Math.PI) / 180;
  return `${(50 + raio * Math.cos(a)).toFixed(1)},${(50 + raio * Math.sin(a)).toFixed(1)}`;
};
const VOLTA = 360 / META;

/** Estrela de cinco pontas: cada acerto seguido acende uma. */
export function Pontas({ acesas, inteira = false }: { acesas: number; inteira?: boolean }) {
  return (
    <svg className={`pontas${inteira ? " inteira" : ""}`} viewBox="0 0 100 100" aria-hidden="true">
      {Array.from({ length: META }, (_, k) => (
        <polygon key={k} className={inteira || k < acesas ? "acesa" : ""}
          points={`50,50 ${ponto(20, k * VOLTA - VOLTA / 2)} ${ponto(47, k * VOLTA)} ${ponto(20, k * VOLTA + VOLTA / 2)}`} />
      ))}
    </svg>
  );
}
