import { useMemo } from "react";
import type { Modo, Partitura } from "../musica/tipos";
import { nomeTonalidade } from "../musica/tonalidade";
import { opcoesDeTom, sugerirTonalidade } from "../musica/transposicao";

/** Escolhe o tom em que a música é mostrada e tocada. Recebe a partitura original. */
export function CampoTom({ original, erro, aoMudar, aoCorrigir }: {
  original: Partitura;
  erro: string | null;
  aoMudar: (quintas: number | null) => void;
  aoCorrigir: (quintas: number, modo: Modo) => void;
}) {
  const { quintas, modo } = original.compassos[0]!;
  const opcoes = useMemo(() => opcoesDeTom(original), [original]);
  const sugestao = useMemo(() => sugerirTonalidade(original), [original]);
  const escolhido = opcoes.some((o) => o.quintas === original.tom) ? original.tom : null;
  return (
    <div className="tom">
      <label>
        Tocar no tom
        <select value={escolhido ?? "original"} onChange={(e) =>
          aoMudar(e.target.value === "original" ? null : Number(e.target.value))}>
          <option value="original">{nomeTonalidade(quintas, modo)} (original)</option>
          {opcoes.map((o) => (
            <option key={o.quintas} value={o.quintas}>
              {nomeTonalidade(o.quintas, modo)}
              {o.fora > 0 && ` · ${o.fora} ${o.fora === 1 ? "nota" : "notas"} fora da 1ª posição`}
            </option>
          ))}
        </select>
      </label>
      {sugestao && (
        <div className="sugestao">
          <p>
            A partitura indica {nomeTonalidade(quintas, modo)}, mas as notas parecem estar
            em {nomeTonalidade(sugestao.quintas, sugestao.modo)}. Se for isso, corrija antes de
            escolher outro tom. As notas não mudam.
          </p>
          <button type="button" className="secundario"
            onClick={() => aoCorrigir(sugestao.quintas, sugestao.modo)}>
            Corrigir para {nomeTonalidade(sugestao.quintas, sugestao.modo)}
          </button>
        </div>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </div>
  );
}
