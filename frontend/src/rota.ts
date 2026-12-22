import { useEffect, useState } from "react";

const ler = () => location.hash.slice(1) || "/";

let bloqueio: (() => boolean) | null = null;

/** Enquanto houver alterações, pergunta antes de sair da tela ou da página. */
export function useConfirmarSaida(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    bloqueio = () => confirm("Há alterações não salvas. Sair e perder essas alterações?");
    const aoFechar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", aoFechar);
    return () => {
      bloqueio = null;
      removeEventListener("beforeunload", aoFechar);
    };
  }, [ativo]);
}

export function irPara(rota: string, substituir = false) {
  if (substituir) location.replace(`#${rota}`);
  else location.hash = rota;
}

/** Título da aba e do histórico; leitores de tela o anunciam. */
export function useTitulo(titulo: string | null) {
  useEffect(() => {
    if (titulo) document.title = `${titulo} · Aprendendo Violino`;
  }, [titulo]);
}

/** Rota atual, guardada depois do "#". */
export function useRota(): string {
  const [rota, setRota] = useState(ler);
  useEffect(() => {
    let atual = ler();
    const aoMudar = () => {
      const nova = ler();
      if (nova === atual) return;
      if (bloqueio && !bloqueio()) {
        history.pushState(null, "", `#${atual}`);
        return;
      }
      atual = nova;
      setRota(nova);
      scrollTo(0, 0);
    };
    addEventListener("hashchange", aoMudar);
    addEventListener("popstate", aoMudar);
    return () => {
      removeEventListener("hashchange", aoMudar);
      removeEventListener("popstate", aoMudar);
    };
  }, []);
  return rota;
}
