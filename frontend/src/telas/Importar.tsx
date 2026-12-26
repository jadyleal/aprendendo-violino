import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  apagarImportacao, criarImportacao, enviarPagina, iniciarImportacao, listarImportacoes,
} from "../api";
import { irPara } from "../rota";
import { Vitrine } from "../universo/Vitrine";
import { useCenario } from "../universo/cenario";

const MAX_ARQUIVOS = 20;

export function Importar() {
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [instalado, setInstalado] = useState(true);

  const naTela = useRef(true);
  useEffect(() => {
    naTela.current = true;
    return () => {
      naTela.current = false;
    };
  }, []);

  useEffect(() => {
    listarImportacoes().then((r) => setInstalado(r.reconhecimento_instalado), () => undefined);
  }, []);

  function acrescentar(novos: File[]) {
    setErro(arquivos.length + novos.length > MAX_ARQUIVOS
      ? `O limite é de ${MAX_ARQUIVOS} arquivos por importação.` : null);
    setArquivos((a) => [...a, ...novos].slice(0, MAX_ARQUIVOS));
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);
    let id: number | null = null;
    try {
      setEnviando(0);
      id = (await criarImportacao()).id;
      for (const [k, arquivo] of arquivos.entries()) {
        setEnviando(k);
        await enviarPagina(id, k, arquivo).catch((e: Error) => {
          throw new Error(`${arquivo.name}: ${e.message}`);
        });
      }
      await iniciarImportacao(id);
      // O envio termina mesmo se o usuário já saiu daqui; aí não o traz de volta.
      if (naTela.current) irPara(`/importacao/${id}`, true);
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(null);
      if (id !== null) apagarImportacao(id).catch(() => undefined);
    }
  }

  const ocupado = enviando !== null;
  const escolher = (campo: HTMLInputElement) => {
    const novos = [...(campo.files ?? [])];
    campo.value = "";
    acrescentar(novos);
  };
  const [sobre, setSobre] = useState(false);
  useCenario({ tipo: "portal", folhas: arquivos.length + (sobre ? 1 : 0), lendo: ocupado || sobre });
  return (
    <>
      <nav><a href="#/">← Biblioteca</a></nav>
      <form className="cenario-lado" onSubmit={enviar}
        onDragOver={(e) => {
          e.preventDefault();
          setSobre(!ocupado);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          if (!ocupado) acrescentar([...e.dataTransfer.files]);
        }}>
        <div className="texto-lado">
          <h1>Importar partitura</h1>
          <p className="chamada">
            Envie a foto de uma partitura impressa. Título, compasso, notas, pausas e digitação são
            preenchidos sozinhos, e você só confere. Arquivos MusicXML também servem.
          </p>
          {!instalado && (
            <p className="erro" role="alert">
              O reconhecimento de fotos não está instalado. No computador, abra
              instalar-reconhecimento.cmd, na pasta do projeto. MusicXML já funciona.
            </p>
          )}
          {arquivos.length > 0 && (
            <>
              {arquivos.length > 1 && <p>As páginas seguem esta ordem e formam uma música só:</p>}
              <ol className="arquivos">
                {arquivos.map((a, k) => (
                  <li key={k}>
                    <span>{a.name}</span>
                    <button type="button" className="secundario" disabled={ocupado}
                      aria-label={`Remover ${a.name}`}
                      onClick={() => setArquivos(arquivos.filter((_, i) => i !== k))}>Remover</button>
                  </li>
                ))}
              </ol>
            </>
          )}
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="acoes">
            <button type="submit" className="grande" disabled={!arquivos.length || ocupado}>
              {ocupado ? `Enviando ${enviando + 1} de ${arquivos.length}…` : "Ler partitura"}
            </button>
          </div>
          <ul className="suave dicas">
            <li>Fotografe de frente, com a folha inteira, sem sombras e em foco.</li>
            <li>Partituras impressas de uma melodia só dão o melhor resultado. Manuscritos não são lidos.</li>
          </ul>
        </div>
        <Vitrine className="portal">
          <label className="arquivo boca">
            <span className="botao">Escolher arquivos</span>
            <span className="suave so-mouse">ou arraste para dentro do anel</span>
            <input type="file" multiple disabled={ocupado}
              accept="image/jpeg,image/png,image/webp,.musicxml,.mxl,.xml"
              onChange={(e) => escolher(e.target)} />
          </label>
          <label className="botao secundario arquivo so-toque">
            Tirar foto
            <input type="file" accept="image/*" capture="environment" disabled={ocupado}
              onChange={(e) => escolher(e.target)} />
          </label>
        </Vitrine>
      </form>
    </>
  );
}
