import { useState } from "react";
import { COR_CORDA } from "../componentes/Pauta";
import { nomeAltura } from "../musica/alturas";
import { CORDAS, MOLDE, descreverDigitacao, notaDoMolde } from "../musica/digitacao";
import { Violino3D } from "./Violino3D";
import { descreverLugar, lugarDaNota } from "./medidas";

const SINAL = { baixo: " ↓", alto: " ↑", normal: "" };

/** Escolher corda e dedo e ver o lugar no violino. */
export function ExplorarViolino() {
  const [corda, setCorda] = useState(1);
  const [k, setK] = useState(2);
  const { altura, digitacao } = notaDoMolde(corda, MOLDE[k]!);
  return (
    <section className="painel explorar" aria-labelledby="titulo-explorar">
      <Violino3D atual={lugarDaNota(altura, digitacao)} />
      <div>
        <h2 id="titulo-explorar">Onde fica cada dedo</h2>
        <p>Escolha a corda e o dedo. O violino mostra o lugar na primeira posição.</p>
        <fieldset>
          <legend>Corda</legend>
          <div className="opcoes">
            {CORDAS.map((c, n) => (
              <button key={c.id} type="button" className="secundario" aria-pressed={n === corda}
                style={{ borderColor: COR_CORDA[c.id] }} onClick={() => setCorda(n)}>{c.nome}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Dedo</legend>
          <div className="opcoes">
            {MOLDE.map((l, n) => (
              <button key={n} type="button" className="secundario" aria-pressed={n === k} onClick={() => setK(n)}
                aria-label={l.dedo ? `Dedo ${l.dedo}${l.variante === "normal" ? "" : ` ${l.variante}`}` : undefined}>
                {l.dedo || "0 (solta)"}{l.variante && SINAL[l.variante]}
              </button>
            ))}
          </div>
        </fieldset>
        <p role="status">
          <strong>{nomeAltura(altura)}</strong>: {descreverDigitacao(digitacao)}.{" "}
          {descreverLugar(digitacao.corda, MOLDE[k]!.semitons)}
        </p>
        <p className="suave">
          O violino não tem marcas no braço: use a medida como ponto de partida e acerte pelo ouvido.
        </p>
      </div>
    </section>
  );
}
