import { nomeTonalidade } from "../musica/tonalidade";
import type { Modo } from "../musica/tipos";

const QUINTAS = Array.from({ length: 15 }, (_, k) => k - 7);

interface Props {
  quintas: number;
  modo: Modo;
  aoMudar: (quintas: number, modo: Modo) => void;
}

export function CampoTonalidade({ quintas, modo, aoMudar }: Props) {
  return (
    <label>
      Tonalidade
      <select
        value={`${quintas}/${modo}`}
        onChange={(e) => {
          const [q, m] = e.target.value.split("/");
          aoMudar(Number(q), m as Modo);
        }}
      >
        {(["maior", "menor"] as const).map((m) => (
          <optgroup key={m} label={m === "maior" ? "Maiores" : "Menores"}>
            {QUINTAS.map((q) => (
              <option key={q} value={`${q}/${m}`}>{nomeTonalidade(q, m)}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
