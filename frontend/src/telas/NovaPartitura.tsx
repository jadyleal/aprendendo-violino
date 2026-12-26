import { type FormEvent, useState } from "react";
import { criarPartitura } from "../api";
import { CampoNumero } from "../componentes/CampoNumero";
import { CampoTonalidade } from "../componentes/CampoTonalidade";
import { criarConteudo } from "../musica/edicao";
import { FIGURAS, NOME_FIGURA, duracaoDoCompasso, pulsoDoCompasso, ticksDaFigura } from "../musica/tempo";
import type { Modo } from "../musica/tipos";
import { irPara } from "../rota";
import { Vitrine } from "../universo/Vitrine";
import { matizDoTom, useCenario } from "../universo/cenario";

export const FORMULAS = ["2/4", "3/4", "4/4", "2/2", "3/8", "6/8", "9/8", "12/8"];

function nomePulso(pulso: number): string {
  for (const pontos of [0, 1]) {
    const f = FIGURAS.find((x) => ticksDaFigura(x, pontos) === pulso);
    if (f) return NOME_FIGURA[f] + (pontos ? " pontuada" : "");
  }
  return "pulso";
}

export function NovaPartitura() {
  const [titulo, setTitulo] = useState("");
  const [compositor, setCompositor] = useState("");
  const [formula, setFormula] = useState("4/4");
  const [tom, setTom] = useState<{ quintas: number; modo: Modo }>({ quintas: 2, modo: "maior" });
  const [bpm, setBpm] = useState(72);
  const [quantidade, setQuantidade] = useState(8);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [tempos, unidade] = formula.split("/").map(Number) as [number, number];

  // O violino ao lado responde às escolhas: sinais da armadura, cor do tom e pulsos no andamento.
  useCenario({
    tipo: "oficina", bpm, quintas: tom.quintas, matiz: matizDoTom(tom.quintas),
    tempos: duracaoDoCompasso(tempos, unidade) / pulsoDoCompasso(tempos, unidade),
  });

  async function criar(evento: FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const p = await criarPartitura(criarConteudo({
        titulo: titulo.trim(), compositor: compositor.trim() || null, tempos, unidade, ...tom,
        bpm, quantidade,
      }));
      irPara(`/partitura/${p.id}/editar`, true);
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  }

  return (
    <div className="cenario-lado">
      <form className="painel formulario" onSubmit={criar}>
        <h1>Nova partitura</h1>
        <p className="suave largo">O violino mostra o que você escolhe: os sinais da tonalidade e os pulsos do compasso, no andamento.</p>
        <label className="largo">
          Título
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} required maxLength={200} />
        </label>
        <label className="largo">
          Compositor (opcional)
          <input value={compositor} onChange={(e) => setCompositor(e.target.value)} maxLength={200} />
        </label>
        <label>
          Compasso
          <select value={formula} onChange={(e) => setFormula(e.target.value)}>
            {FORMULAS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        <CampoTonalidade {...tom} aoMudar={(quintas, modo) => setTom({ quintas, modo })} />
        <CampoNumero rotulo={`BPM (${nomePulso(pulsoDoCompasso(tempos, unidade))})`}
          valor={bpm} min={20} max={300} aoMudar={setBpm} />
        <CampoNumero rotulo="Compassos" valor={quantidade} min={1} max={200} aoMudar={setQuantidade} />
        {erro && <p className="erro largo" role="alert">{erro}</p>}
        <div className="acoes largo">
          <button type="submit" disabled={!titulo.trim() || enviando}>Criar e editar</button>
          <a className="botao secundario" href="#/">Cancelar</a>
        </div>
      </form>
      <Vitrine className="oficina" />
    </div>
  );
}
