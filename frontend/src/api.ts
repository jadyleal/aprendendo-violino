import type { Conteudo, Partitura } from "./musica/tipos";

export interface EstadoAcesso {
  liberado: boolean;
  endereco_celular: string | null;
  pin: string | null;
  /** O servidor também atende em https neste endereço. */
  seguro: boolean;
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
  /** Tom escolhido para tocar, em quintas; nulo é o original. */
  tom: number | null;
  segundos_treinados: number;
  ultimo_treino: string | null;
  /** Compasso, a partir de 0, em que o último treino parou. */
  retomar_compasso: number | null;
}

export interface DadosSessao {
  partitura: number;
  segundos: number;
  velocidade: number;
  modo: "continuo" | "passo";
  /** Compassos repetidos, a partir de 0, inclusive. */
  trecho: { de: number; ate: number } | null;
  /** Onde retomar; nulo no começo ou depois do fim. */
  compasso: number | null;
}

export interface Sessao extends Omit<DadosSessao, "partitura" | "compasso"> {
  id: string;
  partitura: number | null;
  titulo: string;
  inicio: string;
}

export interface Historico { total_segundos: number; total_sessoes: number; sessoes: Sessao[] }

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

export const favoritar = (id: number, favorita: boolean) =>
  pedir<null>(`/partituras/${id}/favorita`, comCorpo("PUT", { favorita }));

export const escolherTom = (id: number, quintas: number | null) =>
  pedir<null>(`/partituras/${id}/tom`, comCorpo("PUT", { quintas }));

export const listarSessoes = () => pedir<Historico>("/sessoes");

/** keepalive: o envio termina mesmo se a página for fechada. */
export const salvarSessao = (id: string, d: DadosSessao) =>
  pedir<null>(`/sessoes/${id}`, { ...comCorpo("PUT", d), keepalive: true });

export const lerRetomada = (id: number) =>
  pedir<{ compasso: number | null }>(`/partituras/${id}/retomada`);

export interface Licao {
  topico: string;
  /** Acertos seguidos até a estrela acender. */
  seguidas: number;
  acesa: boolean;
}
export const listarLicoes = () => pedir<Licao[]>("/licoes");
export const responderLicao = (topico: string, certa: boolean) =>
  pedir<Licao>(`/licoes/${topico}/respostas`, comCorpo("POST", { certa }));

export type EstadoImportacao =
  "recebendo" | "na_fila" | "processando" | "pronta" | "falhou" | "concluida";

export interface ResumoImportacao {
  id: number;
  estado: EstadoImportacao;
  erro: string | null;
  partitura: number | null;
  nomes: string[];
}

/** Posições de 0 a 1. */
export interface LinhaDaFoto {
  /** Começo e fim da pauta no recorte. */
  inicio: number;
  fim: number;
  alargada: boolean;
  /** Cantos na foto, em sentido horário a partir do superior esquerdo; nulo se não se sabe. */
  quadro: [number, number][] | null;
}

export interface Importacao extends Omit<ResumoImportacao, "nomes"> {
  paginas: {
    nome: string; tipo: "imagem" | "musicxml"; erro: string | null; leituras: string[];
    /** Linhas da partitura com recorte, para conferir de perto. */
    linhas: LinhaDaFoto[];
    /** Lida por uma versão anterior do leitor de fotos. */
    desatualizada: boolean;
  }[];
}

export const listarImportacoes = () =>
  pedir<{ reconhecimento_instalado: boolean; itens: ResumoImportacao[] }>("/importacoes");

export const lerImportacao = (id: number) => pedir<Importacao>(`/importacoes/${id}`);

export const criarImportacao = () => pedir<{ id: number }>("/importacoes", { method: "POST" });

export const enviarPagina = (id: number, indice: number, arquivo: File) =>
  pedir<null>(`/importacoes/${id}/paginas/${indice}?nome=${encodeURIComponent(arquivo.name)}`,
    { method: "PUT", body: arquivo });

export const iniciarImportacao = (id: number) =>
  pedir<null>(`/importacoes/${id}/iniciar`, { method: "POST" });

export const concluirImportacao = (id: number, c: Conteudo) =>
  pedir<Partitura>(`/importacoes/${id}/partitura`, comCorpo("POST", c));

export const apagarImportacao = (id: number) =>
  pedir<null>(`/importacoes/${id}`, { method: "DELETE" });

export const urlDaPagina = (id: number, indice: number) =>
  `/api/importacoes/${id}/paginas/${indice}/imagem`;

export const urlDaLinha = (id: number, pagina: number, linha: number) =>
  `/api/importacoes/${id}/paginas/${pagina}/linhas/${linha}`;

export const lerPartitura = (id: number) => pedir<Partitura>(`/partituras/${id}`);

export const criarPartitura = (c: Conteudo) =>
  pedir<Partitura>("/partituras", comCorpo("POST", c));

export const salvarPartitura = (id: number, revisao: number, c: Conteudo) =>
  pedir<Partitura>(`/partituras/${id}`, comCorpo("PUT", { ...c, revisao }));

export const URL_COPIA = "/api/copia";

export const restaurarCopia = (arquivo: File) =>
  pedir<{ musicas: number; anterior: string }>("/copia", { method: "POST", body: arquivo });

export const apagarPartitura = (id: number) =>
  pedir<null>(`/partituras/${id}`, { method: "DELETE" });

/** Andamento de uma lição da trilha do método. */
export interface AndamentoLicao {
  id: string;
  /** Medida pelo microfone ou marcada pela pessoa; nula se ainda não está pronta. */
  pronta: "medida" | "marcada" | null;
  /** De 0 a 3, da melhor gravação. */
  estrelas: number;
  percentual: number | null;
  velocidade: number | null;
  partitura: number | null;
  /** Leitura do livro que ainda não virou música. */
  importacao: number | null;
  segundos_treinados: number;
  ultimo_treino: string | null;
}
export interface RecorteDoLivro { pagina: number; de: number; ate: number }

export const verMetodo = () => pedir<{ livro: boolean; licoes: AndamentoLicao[] }>("/metodo");
export const enviarLivro = (arquivo: File) => pedir<null>("/metodo/livro", { method: "PUT", body: arquivo });
export const urlDoLivro = ({ pagina, de, ate }: RecorteDoLivro) => `/api/metodo/paginas/${pagina}?de=${de}&ate=${ate}`;
export const marcarLicao = (id: string, pronta: boolean) =>
  pedir<AndamentoLicao>(`/metodo/licoes/${id}`, comCorpo("PUT", { pronta }));
export const criarMusicaDaLicao = (id: string, c: Conteudo) =>
  pedir<AndamentoLicao>(`/metodo/licoes/${id}/musica`, comCorpo("POST", c));
export const importarDaLicao = (id: string, nome: string, paginas: RecorteDoLivro[]) =>
  pedir<AndamentoLicao>(`/metodo/licoes/${id}/importar`, comCorpo("POST", { nome, paginas }));
/** Nulo se a música não é de nenhuma lição. */
export const registrarResultado = (
  partitura: number, r: { certas: number; julgadas: number; total: number; velocidade: number },
) => pedir<AndamentoLicao | null>(`/partituras/${partitura}/resultado`, comCorpo("POST", r));
