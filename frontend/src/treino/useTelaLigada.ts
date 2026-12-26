import { useEffect } from "react";

/** Quem está com o violino na mão não toca na tela: sem isto, o celular apagaria no meio da música. */
export function useTelaLigada(ligada: boolean) {
  useEffect(() => {
    // Só existe em endereço seguro.
    if (!ligada || !navigator.wakeLock) return;
    let vivo = true;
    let trava: WakeLockSentinel | null = null;
    navigator.wakeLock.request("screen").then((t) => {
      if (vivo) trava = t;
      else void t.release();
    }, () => undefined); // Bateria fraca, por exemplo: o treino segue igual.
    return () => {
      vivo = false;
      void trava?.release();
    };
  }, [ligada]);
}
