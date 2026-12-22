import { ErroApi, apagarPartitura } from "./api";

/** Pergunta e exclui. Devolve falso se o usuário desistir. */
export async function excluirMusica(m: { id: number; titulo: string; importada: boolean }): Promise<boolean> {
  if (!confirm(`Excluir "${m.titulo}"?\n\nA música${m.importada ? " e a foto ou o arquivo original serão apagados"
    : " será apagada"} para sempre. O tempo que você treinou continua em Progresso.`)) return false;
  try {
    await apagarPartitura(m.id);
  } catch (e) {
    // Já excluída em outro aparelho: o resultado é o desejado.
    if (!(e instanceof ErroApi && e.status === 404)) throw e;
  }
  return true;
}
