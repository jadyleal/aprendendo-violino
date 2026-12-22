import { useState } from "react";
import { URL_COPIA, restaurarCopia } from "../api";

/** Só aparece no computador: a cópia leva tudo, e restaurar substitui tudo. */
export function CopiaSeguranca({ musicas, aoRestaurar }: { musicas: number; aoRestaurar: () => void }) {
  const [estado, setEstado] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function restaurar(arquivo: File) {
    const atuais = musicas === 1 ? "A música que está aqui agora será substituída"
      : `As ${musicas} músicas que estão aqui agora serão substituídas`;
    if (!confirm(`Restaurar "${arquivo.name}"?\n\n${atuais} pelas da cópia, junto com o histórico de treino. `
      + "Antes, o aplicativo guarda uma cópia do que está aqui.")) return;
    setOcupado(true);
    setEstado({ texto: "Restaurando. Não feche o aplicativo…" });
    try {
      const r = await restaurarCopia(arquivo);
      setEstado({
        texto: `Pronto: ${r.musicas === 1 ? "1 música restaurada" : `${r.musicas} músicas restauradas`}. `
          + `O que havia antes está guardado na pasta dados, em ${r.anterior}.`,
      });
      aoRestaurar();
    } catch (e) {
      setEstado({ texto: (e as Error).message, erro: true });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="painel" aria-labelledby="titulo-copia">
      <h2 id="titulo-copia">Cópia de segurança</h2>
      <p>
        Um arquivo com todas as músicas, fotos originais e histórico de treino. Guarde-o em outro
        lugar, como um pen drive. Serve também para levar tudo para outro computador.
      </p>
      <div className="acoes">
        <a className="botao secundario" href={URL_COPIA} download>Baixar cópia</a>
        <label className="botao secundario arquivo">
          Restaurar cópia
          <input type="file" accept=".zip" disabled={ocupado} onChange={(e) => {
            const arquivo = e.target.files?.[0];
            e.target.value = "";
            if (arquivo) void restaurar(arquivo);
          }} />
        </label>
      </div>
      <p role="status" className={estado?.erro ? "erro" : ""}>{estado?.texto}</p>
    </section>
  );
}
