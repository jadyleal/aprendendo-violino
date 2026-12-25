import { type ReactNode, useMemo, useState } from "react";
import { criarPartitura, listarPartituras } from "../api";
import { CampoTonalidade } from "../componentes/CampoTonalidade";
import { Exercicio } from "../componentes/Exercicio";
import { Pauta } from "../componentes/Pauta";
import { digitar } from "../musica/digitacao";
import type { TipoExercicio } from "../musica/exercicios";
import { type Topico, criarEscala, explicarArmadura } from "../musica/teoria";
import type { Conteudo, Modo } from "../musica/tipos";
import { irPara } from "../rota";

interface Pagina { id: Topico; titulo: string; resumo: string; texto: ReactNode; exercicio?: TipoExercicio }

const PAGINAS: Pagina[] = [
  {
    id: "pauta", titulo: "Pauta e notas", resumo: "Ler o nome de cada nota.", exercicio: "leitura",
    texto: (
      <>
        <p>
          A pauta tem cinco linhas e quatro espaços, contados de baixo para cima. Quanto mais alta a
          nota na pauta, mais agudo o som. O violino usa a <strong>clave de Sol</strong>.
        </p>
        <ul>
          <li>Linhas: Mi, Sol, Si, Ré e Fá.</li>
          <li>Espaços: Fá, Lá, Dó e Mi.</li>
        </ul>
        <p>
          Os nomes seguem sempre a ordem Dó, Ré, Mi, Fá, Sol, Lá, Si e recomeçam. Notas fora da pauta
          usam pequenas linhas extras, chamadas <strong>linhas suplementares</strong>.
        </p>
      </>
    ),
  },
  {
    id: "violino", titulo: "Cordas e dedos", resumo: "Achar a nota no violino.", exercicio: "digitacao",
    texto: (
      <>
        <p>
          As cordas são Sol, Ré, Lá e Mi, da mais grave à mais aguda. Corda solta é o dedo 0. O
          indicador é o 1, o médio o 2, o anelar o 3 e o mínimo o 4.
        </p>
        <p>
          Na <strong>primeira posição</strong>, a mão fica perto da ponta do braço. Um mesmo dedo pode
          ficar um pouco mais perto da voluta (<strong>baixo ↓</strong>) ou mais perto do corpo do
          violino (<strong>alto ↑</strong>). Na corda Ré, por exemplo, Fá usa o dedo 2 baixo, e Fá♯, o 2 alto.
        </p>
        <p>O dedo 4 normal dá a mesma nota da próxima corda solta.</p>
        <p>
          Notas mais agudas que o Si5 não cabem na primeira posição. Para elas, a mão sobe pela corda
          Mi, e o app mostra a posição junto do dedo: <strong>3ª</strong> é a terceira posição, em que
          o dedo 1 toca o Lá5.
        </p>
      </>
    ),
  },
  {
    id: "ritmo", titulo: "Figuras e pausas", resumo: "Saber quanto dura cada nota.", exercicio: "ritmo",
    texto: (
      <>
        <p>
          O desenho da nota diz a duração. Cada figura vale metade da anterior: semibreve, mínima,
          semínima, colcheia, semicolcheia, fusa. Cada uma tem uma pausa de mesmo valor.
        </p>
        <ul>
          <li><strong>Ponto:</strong> soma metade do valor da figura.</li>
          <li><strong>Ligadura de prolongamento:</strong> une notas iguais, tocadas como uma só.</li>
          <li><strong>Tercina:</strong> três notas no tempo de duas.</li>
        </ul>
      </>
    ),
  },
  {
    id: "compasso", titulo: "Compassos", resumo: "Contar os pulsos.", exercicio: "compasso",
    texto: (
      <>
        <p>
          As barras verticais dividem a música em compassos. Na fórmula, o número de cima diz quantas
          figuras cabem, e o de baixo diz qual figura: 4 é a semínima, 8 é a colcheia, 2 é a mínima.
        </p>
        <ul>
          <li><strong>Simples</strong> (2/4, 3/4, 4/4): cada pulso se divide em dois.</li>
          <li><strong>Compostos</strong> (6/8, 9/8, 12/8): cada pulso vale três colcheias. Um 6/8 se conta em 2, não em 6.</li>
        </ul>
        <p>Um primeiro compasso incompleto se chama <strong>anacruse</strong>.</p>
      </>
    ),
  },
  {
    id: "tonalidade", titulo: "Acidentes e tonalidade", resumo: "Entender sustenidos e bemóis.",
    exercicio: "armadura",
    texto: (
      <>
        <p>
          O <strong>sustenido ♯</strong> sobe a nota meio tom, o <strong>bemol ♭</strong> desce meio
          tom e o <strong>bequadro ♮</strong> cancela os dois. Escrito ao lado da nota, o sinal vale até
          o fim do compasso.
        </p>
        <p>
          Os sinais depois da clave formam a <strong>armadura</strong> e valem para a música toda. Os
          sustenidos entram na ordem Fá, Dó, Sol, Ré, Lá, Mi, Si, e os bemóis, na ordem inversa.
        </p>
        <p>
          Cada armadura serve a uma tonalidade maior e a uma menor, chamadas relativas. Dó maior e Lá
          menor, por exemplo, não têm nenhum sinal.
        </p>
      </>
    ),
  },
  {
    id: "escalas", titulo: "Escalas", resumo: "Montar e treinar escalas.",
    texto: (
      <>
        <p>
          Escala é uma sequência de notas vizinhas que começa e termina na <strong>tônica</strong>, a
          nota que dá nome à tonalidade. O que muda é a distância entre elas:
        </p>
        <ul>
          <li><strong>Maior:</strong> tom, tom, semitom, tom, tom, tom, semitom.</li>
          <li><strong>Menor natural:</strong> tom, semitom, tom, tom, semitom, tom, tom.</li>
        </ul>
        <p>No violino, dedos separados por um semitom ficam encostados.</p>
      </>
    ),
  },
];

export function Teoria({ topico }: { topico: string | null }) {
  const pagina = PAGINAS.find((p) => p.id === topico);
  if (!pagina)
    return (
      <>
        <h1>Teoria</h1>
        <ul className="partituras">
          {PAGINAS.map((p) => (
            <li key={p.id}>
              <h2><a href={`#/teoria/${p.id}`}>{p.titulo}</a></h2>
              <p>{p.resumo}</p>
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      <nav><a href="#/teoria">← Teoria</a></nav>
      <article className="painel licao">
        <h1>{pagina.titulo}</h1>
        {pagina.texto}
      </article>
      {pagina.id === "escalas" && <Escalas />}
      {pagina.exercicio && <Exercicio key={pagina.id} tipo={pagina.exercicio} />}
    </>
  );
}

function Escalas() {
  const [tom, setTom] = useState<{ quintas: number; modo: Modo }>({ quintas: 2, modo: "maior" });
  const [selecao, setSelecao] = useState({ c: 0, i: 0 });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const escala: Conteudo = useMemo(() => criarEscala(tom.quintas, tom.modo), [tom]);
  const digitacoes = useMemo(() => digitar(escala.compassos), [escala]);

  async function treinar() {
    setSalvando(true);
    setErro(null);
    try {
      // Treinar de novo abre a escala já salva, com o histórico dela.
      const salva = (await listarPartituras())
        .find((x) => x.origem === "criada" && x.titulo === escala.titulo);
      const p = salva ?? await criarPartitura(escala);
      irPara(`/partitura/${p.id}/treinar`);
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
    }
  }

  return (
    <section className="painel" aria-labelledby="titulo-escala">
      <h2 id="titulo-escala">{escala.titulo}</h2>
      <CampoTonalidade {...tom} aoMudar={(quintas, modo) => setTom({ quintas, modo })} />
      <Pauta conteudo={escala} digitacoes={digitacoes} selecao={selecao} aoSelecionar={setSelecao}
        rotulo={`Partitura da ${escala.titulo}`} />
      <p>{explicarArmadura(tom.quintas, tom.modo)}</p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="button" onClick={treinar} disabled={salvando}>Salvar e treinar</button>
        <span className="suave">A escala entra na sua biblioteca.</span>
      </div>
    </section>
  );
}
