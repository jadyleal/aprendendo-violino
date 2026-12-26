import { useContext, useState } from "react";
import { Acesso, enderecoSeguro } from "../acesso";
import { type Leitura, PARA_CRAVELHA, SOLTAS, aconselhar } from "../afinador/afinacao";
import { useAfinador } from "../afinador/useAfinador";
import { CampoNumero } from "../componentes/CampoNumero";
import { temWebGL } from "../galaxia/vista";
import { frequencia } from "../musica/alturas";
import { CORDAS } from "../musica/digitacao";
import { ComoGravar } from "../treino/ComoGravar";
import { microfoneDisponivel } from "../treino/microfone";
import { usePreferencias } from "../treino/preferencias";
import { useTelaLigada } from "../treino/useTelaLigada";
import { Vitrine } from "../universo/Vitrine";
import { useCenario } from "../universo/cenario";

/** O ponteiro vai de -50 a +50 centésimos; além disso, encosta no fim. */
const FUNDO = 50;
const GRAUS = 1.25;
/** Longe assim, entre duas cordas, não dá para saber qual delas soou. */
const DUVIDA = 2;
const numero = (v: number, casas = 1) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const nome = (corda: number) => CORDAS[corda]!.nome;

function medida({ hz, desvio }: Leitura): string {
  const c = Math.round(desvio * 100);
  const falta = Math.abs(desvio) >= 1 ? `${numero(Math.abs(desvio))} semitons ${desvio < 0 ? "abaixo" : "acima"}`
    : c === 0 ? "no centro" : `${Math.abs(c)} ${Math.abs(c) === 1 ? "centésimo" : "centésimos"} ${c < 0 ? "abaixo" : "acima"}`;
  return `${numero(hz)} Hz · ${falta}`;
}

/** Entre duas cordas, e sem a pessoa ter dito qual é, um conselho poderia mandar mexer na corda errada. */
const vizinha = ({ corda, desvio }: Leitura) => {
  const k = corda + Math.sign(desvio);
  return Math.abs(desvio) > DUVIDA && CORDAS[k] ? k : null;
};

function orientar(l: Leitura, fixa: number | null): [titulo: string, texto: string] {
  if (l.outra !== null)
    return [`Parece a corda ${nome(l.outra)}`, `Você escolheu a ${nome(l.corda)}. Confira a corda antes de girar a cravelha.`];
  const outra = fixa === null ? vizinha(l) : null;
  if (outra !== null)
    return ["Qual corda você tocou?", `Este som fica entre a ${nome(l.corda)} e a ${nome(outra)}. Escolha a corda aqui embaixo.`];
  const conselho = aconselhar(l.desvio);
  if (conselho === "afinada")
    return l.firme ? [`✓ ${nome(l.corda)} afinada`, "Pode ir para a próxima corda."] : ["Está no lugar", "Deixe soar mais um pouco."];
  const apertar = conselho === "apertar";
  if (Math.abs(l.desvio) > PARA_CRAVELHA)
    return [apertar ? "↑ Grave: aperte a corda" : "↓ Aguda: solte a corda",
      apertar ? `Cravelha para longe de você, bem devagar.${l.corda === 3 ? " A Mi é a que mais arrebenta." : ""}`
        : "Cravelha na sua direção, bem devagar."];
  return [apertar ? "↑ Um pouco grave" : "↓ Um pouco aguda",
    `Microafinador no sentido ${apertar ? "horário" : "anti-horário"}. Se a corda não tiver um, só um toque na cravelha.`];
}

export function Afinador() {
  const [p, mudar] = usePreferencias();
  const [fixa, setFixa] = useState<number | null>(null);
  const { estado, erro, escuta, afinadas, tom, ligar, desligar, tocarTom } = useAfinador(p.a4, fixa);
  const seguro = enderecoSeguro(useContext(Acesso));
  const ligado = estado === "ligado";
  useTelaLigada(ligado || tom !== null);

  const l = escuta?.leitura ?? null;
  const corda = tom ?? l?.corda ?? fixa;
  const duvida = l !== null && (l.outra !== null || (fixa === null && vizinha(l) !== null));
  const naAltura = l !== null && !duvida && aconselhar(l.desvio) === "afinada";
  useCenario({
    tipo: "cravelhas", corda, afinadas,
    girar: !l || duvida || Math.abs(l.desvio) <= PARA_CRAVELHA ? 0 : l.desvio < 0 ? 1 : -1,
    // Volume real, em escala de ouvido; em degraus, para não refazer a cena à toa.
    som: tom !== null ? 0.7 : escuta?.soando ? Math.round(Math.min(1, Math.max(0.15, 1 + Math.log10(escuta.volume * 8) / 2)) * 20) / 20 : 0,
  });

  const [titulo, texto] = tom !== null ? [`Ouvindo a ${nome(tom)}`, "Enquanto o aplicativo toca, o microfone não mede."]
    : l ? orientar(l, fixa)
      : !ligado ? ["Quatro cordas, uma de cada vez", "Ligue o microfone ou toque em Ouvir para afinar de ouvido."]
        : afinadas.length === 4 ? ["✓ As quatro estão afinadas", "Passe por todas mais uma vez: apertar uma corda mexe nas outras."]
          : [fixa === null ? "Toque uma corda solta" : `Toque a corda ${nome(fixa)}`,
            "Com o arco ou beliscando. Abafe as outras com a mão."];
  const angulo = l ? Math.max(-FUNDO, Math.min(FUNDO, l.desvio * 100)) * GRAUS : 0;

  return (
    <div className="cenario-lado">
      <section className="painel afinador" data-corda={corda ?? undefined} aria-labelledby="titulo-afinador">
        <h1 id="titulo-afinador">Afinador</h1>
        <div className={`mostrador${naAltura ? " na-altura" : ""}${escuta?.soando ? "" : " apagado"}`}>
          <Arco angulo={angulo} />
          <p className="som">{corda === null ? "—" : nome(corda)}</p>
          <p className="medida">{l ? medida(l) : corda === null ? "" : `${numero(frequencia(SOLTAS[corda]!, p.a4))} Hz é o som certo`}</p>
        </div>
        <p className="conselho" role="status"><strong>{titulo}</strong><span>{texto}</span></p>

        {erro && <p className="erro" role="alert">{erro}</p>}
        {microfoneDisponivel() ? (
          <div className="acoes">
            {ligado ? <button type="button" className="secundario" onClick={desligar}>Desligar microfone</button>
              : <button type="button" className="grande" disabled={estado === "abrindo"} onClick={ligar}>
                {estado === "abrindo" ? "Ligando…" : "Ligar microfone"}
              </button>}
          </div>
        ) : seguro ? (
          <details>
            <summary>Usar o microfone neste aparelho</summary>
            <ComoGravar endereco={seguro} botao="Ligar microfone" />
          </details>
        ) : <p className="suave">Este navegador não oferece o microfone neste endereço. Dá para afinar de ouvido com os sons abaixo.</p>}

        <ul className="cordas-soltas" aria-label="Cordas soltas">
          {CORDAS.map((c, k) => (
            <li key={c.id}>
              <button type="button" className="secundario corda-solta" aria-pressed={fixa === k}
                onClick={() => setFixa(fixa === k ? null : k)}>
                {c.nome}<small>{afinadas.includes(k) ? "✓ afinada" : `${numero(frequencia(SOLTAS[k]!, p.a4), 0)} Hz`}</small>
              </button>
              <button type="button" className="secundario" aria-label={tom === k ? `Parar o som da ${c.nome}` : `Ouvir a ${c.nome}`}
                onClick={() => tocarTom(k)}>{tom === k ? "Parar" : "Ouvir"}</button>
            </li>
          ))}
        </ul>
        <p className="suave">
          {fixa === null ? "O aplicativo descobre a corda sozinho. Se ela estiver nova ou muito frouxa, escolha qual é."
            : `Medindo só a corda ${nome(fixa)}. Toque nela de novo para voltar ao automático.`}
        </p>

        <details>
          <summary>Como afinar sem arrebentar a corda</summary>
          <ol>
            <li>Sente-se com o violino em pé no colo, de frente para você.</li>
            <li>Comece pela Lá. Depois Ré, Sol e, por último, a Mi, que é a mais fina.</li>
            <li>Longe do som certo, use a cravelha. Solte um pouco antes de apertar e empurre-a para dentro enquanto gira, para ela não escapar.</li>
            <li>Perto do som certo, use o microafinador, o parafuso pequeno no estandarte.</li>
            <li>Se a corda passar do som certo, pare e solte. Não continue apertando.</li>
          </ol>
        </details>
        <details>
          <summary>Lá de referência: {p.a4} Hz</summary>
          <div className="referencia">
            <CampoNumero rotulo="Lá (Hz)" valor={p.a4} min={430} max={450} aoMudar={(a4) => mudar({ a4 })} />
          </div>
          <p className="suave">O mais comum é 440. Vale também para o som e a avaliação do treino neste aparelho.</p>
        </details>
      </section>
      {temWebGL() && <Vitrine className="cravelhas" />}
    </div>
  );
}

function Arco({ angulo }: { angulo: number }) {
  const ponto = (centesimos: number, raio: number) => {
    const a = (centesimos * GRAUS * Math.PI) / 180;
    return [160 + raio * Math.sin(a), 170 - raio * Math.cos(a)] as const;
  };
  const [de, ate] = [ponto(-5, 140), ponto(5, 140)];
  return (
    <svg viewBox="0 0 320 185" aria-hidden="true">
      <path className="certo" d={`M${de} A140 140 0 0 1 ${ate}`} />
      {Array.from({ length: 21 }, (_, k) => (k - 10) * 5).map((c) => {
        const [[x1, y1], [x2, y2]] = [ponto(c, c % 25 ? 133 : 126), ponto(c, 146)];
        return <line key={c} className={c % 25 ? "risco" : "risco maior"} x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
      <text x="38" y="150">grave</text>
      <text x="282" y="150">aguda</text>
      <g className="agulha" style={{ transform: `rotate(${angulo}deg)` }}>
        <path d="M155.500 170L159 44h2l3.500 126z" />
        <circle cx="160" cy="170" r="10" />
      </g>
    </svg>
  );
}
