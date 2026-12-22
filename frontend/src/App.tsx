import { useCallback, useEffect, useState } from "react";
import { type EstadoAcesso, verAcesso } from "./api";
import { Biblioteca } from "./telas/Biblioteca";
import { useRota } from "./rota";
import { EntradaPin } from "./telas/EntradaPin";
import { NovaPartitura } from "./telas/NovaPartitura";
import { TelaPartitura } from "./telas/TelaPartitura";

export function App() {
  const [acesso, setAcesso] = useState<EstadoAcesso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rota = useRota();

  const carregar = useCallback(() => {
    setErro(null);
    verAcesso().then(setAcesso, (e: Error) => setErro(e.message));
  }, []);

  useEffect(carregar, [carregar]);

  return (
    <>
      <header className="topo">
        <img src="/icone.svg" alt="" width="36" height="36" />
        <span>Aprendendo Violino</span>
      </header>
      <main>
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
  if (rota === "/nova") return <NovaPartitura />;
  return <Biblioteca acesso={acesso} aoPerderAcesso={aoPerderAcesso} />;
}
