import { FIGURAS } from "../musica/tempo";
import type { Figura } from "../musica/tipos";

export function IconeFigura({ figura }: { figura: Figura }) {
  const n = FIGURAS.indexOf(figura);
  return (
    <svg viewBox="0 0 20 30" width="20" height="30" aria-hidden="true">
      <ellipse cx="7" cy="24" rx="5" ry="3.6" transform="rotate(-20 7 24)" strokeWidth="1.8"
        stroke="currentColor" fill={n < 2 ? "none" : "currentColor"} />
      {n > 0 && <path d="M12 23V3" stroke="currentColor" strokeWidth="1.8" />}
      {Array.from({ length: Math.max(0, n - 2) }, (_, k) => (
        <path key={k} d={`M12 ${3 + k * 5}q1 5 6 7`} stroke="currentColor" strokeWidth="2" fill="none" />
      ))}
    </svg>
  );
}
