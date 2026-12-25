import { useCallback, useEffect, useRef, useState } from "react";
import { type EstadoAcesso, verAcesso } from "./api";
import { Biblioteca } from "./telas/Biblioteca";
import { Universo } from "./componentes/Universo";
import { useRota, useTitulo } from "./rota";
import { EntradaPin } from "./telas/EntradaPin";
import { Importar } from "./telas/Importar";
import { NovaPartitura } from "./telas/NovaPartitura";
import { Progresso } from "./telas/Progresso";
import { TelaImportacao } from "./telas/TelaImportacao";
import { TelaPartitura } from "./telas/TelaPartitura";
import { Teoria } from "./telas/Teoria";

const TITULOS: Record<string, string> = {
  "": "Biblioteca", teoria: "Teoria", progresso: "Progresso", importar: "Importar", nova: "Nova partitura",
  importacao: "Conferir importação",
};

export function App() {
  const [acesso, setAcesso] = useState<EstadoAcesso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rota = useRota();

  const carregar = useCallback(() => {
    setErro(null);
    verAcesso().then(setAcesso, (e: Error) => setErro(e.message));
  }, []);

  useEffect(carregar, [carregar]);
  // A página da música põe o próprio título, com o nome dela.
  useTitulo(TITULOS[rota.split("/")[1] ?? ""] ?? null);

  const principal = useRef<HTMLElement>(null);
  const rotaAnterior = useRef(rota);
  useEffect(() => {
    if (rotaAnterior.current === rota) return;
    rotaAnterior.current = rota;
    // Teclado e leitor de tela seguem para a tela nova, sem passar pelo menu de novo.
    principal.current?.focus({ preventScroll: true });
  }, [rota]);

  return (
    <>
      <Universo />
      <button type="button" className="pular" onClick={() => principal.current?.focus()}>
        Pular para o conteúdo
      </button>
      <header className="topo">
        <img src="/icone.svg" alt="" width="36" height="36" />
        <span>Aprendendo Violino</span>
        {acesso?.liberado && (
          <nav aria-label="Principal">
            {([["/", "Biblioteca"], ["/teoria", "Teoria"], ["/progresso", "Progresso"]] as const)
              .map(([destino, nome]) => (
                <a key={destino} href={`#${destino}`} aria-current={
                  (destino === "/" ? rota === "/" : rota.startsWith(destino)) ? "page" : undefined
                }>{nome}</a>
              ))}
          </nav>
        )}
      </header>
      <main ref={principal} tabIndex={-1}>
        {erro ? (
          <div className="aviso" role="alert">
            <p>{erro}</p>
            <button type="button" onClick={carregar}>Tentar de novo</button>
          </div>
        ) : !acesso ? (
          <p role="status">Conectando…</p>
        ) : acesso.liberado ? (
          <Tela rota={rota} acesso={acesso} aoPerderAcesso={carregar} />
        ) : (
          <EntradaPin aoLiberar={setAcesso} />
        )}
      </main>
    </>
  );
}

function Tela({ rota, acesso, aoPerderAcesso }: {
  rota: string; acesso: EstadoAcesso; aoPerderAcesso: () => void;
}) {
  const partitura = /^\/partitura\/(\d+)(?:\/(editar|treinar))?$/.exec(rota);
  if (partitura) {
    const id = Number(partitura[1]);
    return (
      <TelaPartitura key={id} id={id} modo={(partitura[2] as "editar" | "treinar" | undefined) ?? "ver"}
        aoPerderAcesso={aoPerderAcesso} />
    );
  }
  const importacao = /^\/importacao\/(\d+)$/.exec(rota);
  if (importacao)
    return <TelaImportacao key={rota} id={Number(importacao[1])} aoPerderAcesso={aoPerderAcesso} />;
  const teoria = /^\/teoria(?:\/(\w+))?$/.exec(rota);
  if (teoria) return <Teoria topico={teoria[1] ?? null} />;
  if (rota === "/progresso") return <Progresso aoPerderAcesso={aoPerderAcesso} />;
  if (rota === "/importar") return <Importar />;
  if (rota === "/nova") return <NovaPartitura />;
  return <Biblioteca acesso={acesso} aoPerderAcesso={aoPerderAcesso} />;
}
