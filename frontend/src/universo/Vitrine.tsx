import { type ReactNode, useRef } from "react";
import { useAncora } from "./cenario";

/** Lugar na página onde o objeto 3D do cenário aparece, atrás do conteúdo. */
export function Vitrine({ className = "", children }: { className?: string; children?: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  useAncora(area);
  return <div ref={area} className={`vitrine ${className}`}>{children}</div>;
}
