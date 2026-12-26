import { useCallback, useEffect, useRef, useState } from "react";
import { type EstadoAcesso, verAcesso } from "./api";
import { Acesso } from "./acesso";
import { Afinador } from "./telas/Afinador";
import { Biblioteca } from "./telas/Biblioteca";
import { MenuNave } from "./componentes/MenuNave";
import { useRelevo } from "./universo/relevo";
import { Universo } from "./universo/Universo";
import { useRota, useTitulo } from "./rota";
import { EntradaPin } from "./telas/EntradaPin";
import { Importar } from "./telas/Importar";
import { Metodo } from "./telas/Metodo";
import { NovaPartitura } from "./telas/NovaPartitura";
import { Progresso } from "./telas/Progresso";
import { TelaImportacao } from "./telas/TelaImportacao";
import { TelaPartitura } from "./telas/TelaPartitura";
import { Teoria } from "./telas/Teoria";

const TITULOS: Record<string, string> = {
  "": "Biblioteca", metodo: "Aprender", teoria: "Teoria", progresso: "Progresso", importar: "Importar", afinador: "Afinador", nova: "Nova partitura",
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

  useRelevo();

  const principal = useRef<HTMLElement>(null);
  const rotaAnterior = useRef(rota);
  useEffect(() => {
    if (rotaAnterior.current === rota) return;
    rotaAnterior.current = rota;
    // Teclado e leitor de tela seguem para a tela nova, sem passar pelo menu de novo.
    principal.current?.focus({ preventScroll: true });
    // Só a opacidade: outra animação aqui desalinharia as telas que ocupam a janela toda.
    if (!document.documentElement.hasAttribute("data-calmo"))
      principal.current?.animate?.([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], 700);
  }, [rota]);

  return (
    <>
      <Universo rota={rota} />
      <button type="button" className="pular" onClick={() => principal.current?.focus()}>
        Pular para o conteúdo
      </button>
      <header className="topo">
        <img src="/icone.svg" alt="" width="36" height="36" />
        <span>Aprendendo Violino</span>
        {acesso?.liberado && <MenuNave rota={rota} />}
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
          <Acesso value={acesso}><Tela rota={rota} acesso={acesso} aoPerderAcesso={carregar} /></Acesso>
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
  const metodo = /^\/metodo(?:\/(\d+|licao\/[a-z0-9-]+))?$/.exec(rota);
  if (metodo) return <Metodo sub={metodo[1] ?? null} aoPerderAcesso={aoPerderAcesso} />;
  if (rota === "/progresso") return <Progresso aoPerderAcesso={aoPerderAcesso} />;
  if (rota === "/importar") return <Importar />;
  if (rota === "/afinador") return <Afinador />;
  if (rota === "/nova") return <NovaPartitura />;
  return <Biblioteca acesso={acesso} aoPerderAcesso={aoPerderAcesso} />;
}
