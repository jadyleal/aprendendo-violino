import type { Conteudo, Partitura } from "./musica/tipos";

export interface EstadoAcesso {
  liberado: boolean;
  endereco_celular: string | null;
  pin: string | null;
}

export interface ResumoPartitura {
  id: number;
  titulo: string;
  compositor: string | null;
  origem: "exemplo" | "criada" | "importada";
  favorita: boolean;
  compassos: number;
  notas: number;
  bpm: number | null;
  formula_compasso: string | null;
  tonalidade_quintas: number | null;
  tonalidade_modo: "maior" | "menor" | null;
}

export class ErroApi extends Error {
  readonly status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

async function pedir<T>(caminho: string, opcoes?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api${caminho}`, opcoes);
  } catch {
    throw new ErroApi(0, "Sem conexão. Verifique se o servidor está ligado no computador.");
  }
  const corpo: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const detalhe = (corpo as { detail?: unknown } | null)?.detail;
    throw new ErroApi(
      resposta.status,
      typeof detalhe === "string" ? detalhe : "O servidor não conseguiu responder. Tente de novo.",
    );
  }
  return corpo as T;
}

export const verAcesso = () => pedir<EstadoAcesso>("/acesso");

export const informarPin = (pin: string) =>
  pedir<EstadoAcesso>("/acesso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin }),
  });

export const listarPartituras = () => pedir<ResumoPartitura[]>("/partituras");

const comCorpo = (method: string, corpo: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
});

export const lerPartitura = (id: number) => pedir<Partitura>(`/partituras/${id}`);

export const criarPartitura = (c: Conteudo) =>
  pedir<Partitura>("/partituras", comCorpo("POST", c));

export const salvarPartitura = (id: number, revisao: number, c: Conteudo) =>
  pedir<Partitura>(`/partituras/${id}`, comCorpo("PUT", { ...c, revisao }));

export const apagarPartitura = (id: number) =>
  pedir<null>(`/partituras/${id}`, { method: "DELETE" });
