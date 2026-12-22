import { useEffect, useState } from "react";

/** Acompanha uma consulta de mídia do CSS. */
export function useMidia(consulta: string): boolean {
  const [vale, setVale] = useState(() => globalThis.matchMedia?.(consulta).matches ?? false);
  useEffect(() => {
    const m = globalThis.matchMedia?.(consulta);
    if (!m) return;
    const mudar = () => setVale(m.matches);
    mudar();
    m.addEventListener("change", mudar);
    return () => m.removeEventListener("change", mudar);
  }, [consulta]);
  return vale;
}
