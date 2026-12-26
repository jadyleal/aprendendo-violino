import { createContext } from "react";
import type { EstadoAcesso } from "./api";

export const Acesso = createContext<EstadoAcesso | null>(null);

/** O mesmo lugar em https, se esta página veio em http de outro aparelho e o servidor atende. */
export function enderecoSeguro(
  acesso: EstadoAcesso | null, { protocol, href }: Pick<Location, "protocol" | "href"> = location,
): string | null {
  // No próprio computador o navegador já libera o microfone.
  if (!acesso?.seguro || protocol !== "http:" || globalThis.isSecureContext) return null;
  return href.replace(/^http:/, "https:");
}
