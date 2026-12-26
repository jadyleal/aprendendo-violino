import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ErroApi, type Importacao, apagarImportacao, concluirImportacao, iniciarImportacao, lerImportacao, verMetodo,
} from "../api";
import { LinhaDoOriginal, Original } from "../componentes/Original";
import { acharLicao } from "../metodo/niveis";
import { type Formula, importar } from "../musica/importar";
import { dividirEmSetores } from "../musica/setores";
import { ErroMusical, type Conteudo } from "../musica/tipos";
import { irPara } from "../rota";
import { Vitrine } from "../universo/Vitrine";
import { useCenario } from "../universo/cenario";
import { FORMULAS } from "./NovaPartitura";
import { Editor } from "./TelaPartitura";

const INTERVALO = 1500;

interface Nomes { titulo: string; compositor: string | null }

async function nomesDaLicao(importacao: number): Promise<Nomes | null> {
  // Sem a trilha, ficam os nomes que o leitor achou.
  const { licoes } = await verMetodo().catch(() => ({ licoes: [] }));
  const licao = acharLicao(licoes.find((l) => l.importacao === importacao)?.id ?? "")?.licao;
  return licao ? { titulo: licao.titulo, compositor: licao.autor ?? null } : null;
}

export function TelaImportacao({ id, aoPerderAcesso }: { id: number; aoPerderAcesso: () => void }) {
  const [importacao, setImportacao] = useState<Importacao | null>(null);
  /** Título e autor da lição do método: mais certos que os lidos na folha. */
  const [nomes, setNomes] = useState<Nomes | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    let espera = 0;
    const consultar = () => lerImportacao(id).then(async (i) => {
      const achados = i.estado === "pronta" ? await nomesDaLicao(id) : null;
      if (!vivo) return;
      setNomes(achados);
      setErro(null);
      if (i.estado === "concluida" && i.partitura) {
        irPara(`/partitura/${i.partitura}`, true);
        return;
      }
      setImportacao(i);
      if (i.estado === "na_fila" || i.estado === "processando")
        espera = window.setTimeout(consultar, INTERVALO);
    }, (e: Error) => {
      if (!vivo) return;
      if (e instanceof ErroApi && e.status === 401) aoPerderAcesso();
      else setErro(e.message);
    });
    void consultar();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [id, tentativa, aoPerderAcesso]);

  const lendo = importacao?.estado === "na_fila" || importacao?.estado === "processando";
  useCenario(lendo ? {
    tipo: "portal", folhas: importacao.paginas.length, lendo: importacao.estado === "processando",
  } : null);

  function descartar() {
    if (!confirm("Descartar esta importação e os arquivos enviados?")) return;
    apagarImportacao(id).then(() => irPara("/", true), (e: Error) => setErro(e.message));
  }

  function tentarDeNovo() {
    iniciarImportacao(id).then(() => setTentativa((t) => t + 1), (e: Error) => setErro(e.message));
  }

  if (erro)
    return (
      <div className="aviso" role="alert">
        <p>{erro}</p>
        <button type="button" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button>
        <a href="#/">Voltar à biblioteca</a>
      </div>
    );
  if (!importacao) return <p role="status">Abrindo importação…</p>;
  if (importacao.estado === "pronta") return (
    <Revisao nomes={nomes} importacao={importacao} descartar={descartar} lerDeNovo={tentarDeNovo} />
  );
  if (importacao.estado === "falhou")
    return (
      <>
        <nav><a href="#/">← Biblioteca</a></nav>
        <div className="aviso" role="alert">
          <h1>Não foi possível ler a partitura</h1>
          <p>{importacao.erro}</p>
          <div className="acoes">
            <a className="botao" href="#/importar">Enviar outra foto</a>
            <button type="button" className="secundario" onClick={tentarDeNovo}>Tentar de novo</button>
            <button type="button" className="perigo" onClick={descartar}>Descartar</button>
          </div>
        </div>
        <Original importacao={id} paginas={importacao.paginas} />
      </>
    );
  return (
    <>
      <nav><a href="#/">← Biblioteca</a></nav>
      <div className="cenario-lado">
        <section className="painel">
          <h1>{importacao.estado === "na_fila" ? "Na fila" : "Lendo a partitura…"}</h1>
          <progress aria-label="Reconhecimento em andamento" />
          <p role="status">
            Cada página costuma levar menos de um minuto. Você pode sair desta tela: a leitura
            continua, e o resultado aparece na biblioteca.
          </p>
        </section>
        <Vitrine className="portal" />
      </div>
      <Original importacao={id} paginas={importacao.paginas} />
    </>
  );
}

function Revisao({ importacao, nomes, descartar, lerDeNovo }: {
  importacao: Importacao; nomes: Nomes | null; descartar: () => void; lerDeNovo: () => void;
}) {
  const [formula, setFormula] = useState<Formula | null>(null);
  const resultado = useMemo(() => {
    try {
      const r = importar(
        importacao.paginas.map((p) => ({ nome: p.nome, foto: p.tipo === "imagem", leituras: p.leituras })),
        importacao.paginas[0]!.nome.replace(/\.[^.]+$/, ""), formula);
      const { setores, compassos } = dividirEmSetores(r.conteudo.compassos, r.lugares);
      return { ...r, setores, conteudo: { ...r.conteudo, ...nomes, compassos } };
    } catch (e) {
      if (e instanceof ErroMusical) return e.message;
      console.error(e);
      return "Ocorreu um erro inesperado ao montar esta partitura.";
    }
  }, [importacao, nomes, formula]);
  const salvar = useCallback(
    (c: Conteudo) => concluirImportacao(importacao.id, {
      ...c, compassos: c.compassos.map(({ setor: _, ...compasso }) => compasso),
    }), [importacao.id]);
  const apagar = useCallback(() => apagarImportacao(importacao.id), [importacao.id]);

  if (typeof resultado === "string")
    return (
      <div className="aviso" role="alert">
        <h1>Não foi possível montar a partitura</h1>
        <p>{resultado}</p>
        <div className="acoes">
          <a className="botao" href="#/importar">Enviar outro arquivo</a>
          <button type="button" className="perigo" onClick={descartar}>Descartar</button>
        </div>
      </div>
    );
  const { tempos, unidade } = resultado.conteudo.compassos[0]!;
  const atual = `${tempos}/${unidade}`;
  const mudarFormula = (nova: string, alterado: boolean) => {
    if (alterado && !confirm("Mudar o compasso remonta a partitura e desfaz suas correções. Continuar?"))
      return;
    const [t, u] = nova.split("/").map(Number) as [number, number];
    setFormula({ tempos: t, unidade: u });
  };
  return (
    <>
      {importacao.paginas.some((p) => p.desatualizada) && (
        <div className="painel" role="note">
          <p>O leitor de fotos melhorou depois que esta foto foi lida.</p>
          <button type="button" onClick={() => {
            if (confirm("Ler a foto de novo desfaz as correções feitas nesta tela. Continuar?")) lerDeNovo();
          }}>Ler a foto de novo</button>
        </div>
      )}
      <div className="revisao">
        <Editor key={atual} inicial={resultado.conteudo} editando conferencia={{
          avisos: resultado.avisos, salvar, descartar: apagar,
          setores: resultado.setores, variasPaginas: importacao.paginas.length > 1,
          foto: (marcas, setor, aoEscolher) => (
            <Original importacao={importacao.id} paginas={importacao.paginas} marcas={marcas}
              atual={setor} aoEscolher={aoEscolher} />
          ),
          trecho: (lugar, titulo) => {
            const linha = importacao.paginas[lugar.pagina]?.linhas[lugar.linha];
            return linha && (
              <LinhaDoOriginal importacao={importacao.id} lugar={lugar} linha={linha} titulo={titulo} />
            );
          },
          formula: (alterado) => (
            <label>
              Compasso
              <select value={atual} onChange={(e) => mudarFormula(e.target.value, alterado)}>
                {[...new Set([atual, ...FORMULAS])].map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
          ),
        }} />
      </div>
    </>
  );
}
