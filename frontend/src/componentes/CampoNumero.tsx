import { useState } from "react";

interface Props {
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  aoMudar: (valor: number) => void;
}

/** Só repassa valores válidos, mas deixa digitar livremente. */
export function CampoNumero({ rotulo, valor, min, max, aoMudar }: Props) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <label>
      {rotulo}
      <input
        type="number" inputMode="numeric" min={min} max={max} step={1}
        value={texto ?? valor}
        onChange={(e) => {
          setTexto(e.target.value);
          const n = Number(e.target.value);
          if (Number.isInteger(n) && n >= min && n <= max) aoMudar(n);
        }}
        onBlur={() => setTexto(null)}
      />
    </label>
  );
}
