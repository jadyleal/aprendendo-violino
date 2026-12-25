/**
 * Operações de edição. Nenhuma altera o que recebe: todas devolvem um conteúdo novo.
 * O compasso está sempre completo; o que sobra vira pausa.
 */

import { midi } from "./alturas";
import {
  FIGURAS, agrupar, duracaoDoCompasso, ehQuialtera, preencherComPausas, pulsoDoCompasso,
  ticksDaFigura,
} from "./tempo";
import {
  ErroMusical, type Altura, type Compasso, type Conteudo, type Digitacao, type Evento,
  type Figura, type Modo,
} from "./tipos";

export function compassoVazio(
  modelo: Pick<Compasso, "tempos" | "unidade" | "quintas" | "modo">,
): Compasso {
  const { tempos, unidade, quintas, modo } = modelo;
  const duracao = duracaoDoCompasso(tempos, unidade);
  return {
    tempos, unidade, quintas, modo, duracao,
    eventos: preencherComPausas(0, duracao, { tempos, unidade, duracao }),
  };
}

export interface NovaPartitura {
  titulo: string;
  compositor: string | null;
  tempos: number;
  unidade: number;
  quintas: number;
  modo: Modo;
  bpm: number;
  quantidade: number;
}

export function criarConteudo(n: NovaPartitura): Conteudo {
  return {
    titulo: n.titulo,
    compositor: n.compositor,
    andamentos: [{ tick: 0, bpm: n.bpm, pulso: pulsoDoCompasso(n.tempos, n.unidade) }],
    compassos: Array.from({ length: n.quantidade }, () => compassoVazio(n)),
  };
}

/** Remove ligaduras cuja próxima nota não tem a mesma altura. */
export function conferirLigaduras(compassos: Compasso[]): Compasso[] {
  const lista = compassos.flatMap((c) => c.eventos);
  let n = 0;
  return compassos.map((c) => {
    let mudou = false;
    const eventos = c.eventos.map((e) => {
      const proximo = lista[++n];
      if (!e.ligada || (e.altura && proximo?.altura && midi(e.altura) === midi(proximo.altura)))
        return e;
      mudou = true;
      return { ...e, ligada: false };
    });
    return mudou ? { ...c, eventos } : c;
  });
}

function trocarEventos(conteudo: Conteudo, c: number, eventos: Evento[]): Conteudo {
  const compassos = conteudo.compassos.map((x, k) => (k === c ? { ...x, eventos } : x));
  return { ...conteudo, compassos: conferirLigaduras(compassos) };
}

export function eventoEm(conteudo: Conteudo, c: number, i: number): Evento {
  const evento = conteudo.compassos[c]?.eventos[i];
  if (!evento) throw new RangeError(`Evento inexistente: ${c}/${i}`);
  return evento;
}

export type Som = Pick<Evento, "altura" | "digitacao" | "ligada">;
export const SILENCIO: Som = { altura: null, digitacao: null, ligada: false };

/** Troca nota ou pausa mantendo a duração. */
export function definirSom(conteudo: Conteudo, c: number, i: number, som: Som): Conteudo {
  const eventos = conteudo.compassos[c]!.eventos.map((e, k): Evento =>
    k === i ? { ...e, ...som, tipo: som.altura ? "nota" : "pausa" } : e);
  return trocarEventos(conteudo, c, eventos);
}

export function definirAltura(conteudo: Conteudo, c: number, i: number, altura: Altura): Conteudo {
  const e = eventoEm(conteudo, c, i);
  const igual = e.altura !== null && midi(e.altura) === midi(altura);
  return definirSom(conteudo, c, i, {
    altura, ligada: e.ligada, digitacao: igual ? e.digitacao : null,
  });
}

export function definirDigitacao(
  conteudo: Conteudo, c: number, i: number, digitacao: Digitacao | null,
): Conteudo {
  const { altura, ligada } = eventoEm(conteudo, c, i);
  return definirSom(conteudo, c, i, { altura, ligada, digitacao });
}

/** Coloca um som com outra duração, sobrescrevendo o que estiver no caminho. */
export function colocar(
  conteudo: Conteudo, c: number, i: number, som: Som, figura: Figura, pontos: number,
): Conteudo {
  const compasso = conteudo.compassos[c]!;
  const alvo = eventoEm(conteudo, c, i);
  const duracao = ticksDaFigura(figura, pontos);
  if (duracao === alvo.duracao && !ehQuialtera(alvo)) {
    // Figura igual em ticks é a mesma figura: só muda o som.
    return definirSom(conteudo, c, i, som);
  }
  const inicio = alvo.inicio;
  const fim = inicio + duracao;
  if (fim > compasso.duracao) throw new ErroMusical("Essa duração não cabe no compasso.");
  const grupos = agrupar(compasso.eventos);
  const limites = (g: Evento[]) => [g[0]!.inicio, g.at(-1)!.inicio + g.at(-1)!.duracao] as const;
  const atingidos = grupos.filter((g) => limites(g)[0] < fim && limites(g)[1] > inicio);
  if (limites(atingidos[0]!)[0] !== inicio)
    throw new ErroMusical("Desfaça a tercina antes de mudar a duração desta nota.");
  const ate = limites(atingidos.at(-1)!)[1];
  const novo: Evento = {
    ...som, inicio, duracao, figura, pontos, quialtera: [1, 1],
    tipo: som.altura ? "nota" : "pausa",
  };
  return trocarEventos(conteudo, c, [
    ...compasso.eventos.filter((e) => e.inicio < inicio),
    novo,
    ...preencherComPausas(fim, ate, compasso),
    ...compasso.eventos.filter((e) => e.inicio >= ate),
  ]);
}

const recusarTercina = (e: Evento) => {
  if (ehQuialtera(e)) throw new ErroMusical("Desfaça a tercina antes de mexer nesta nota.");
};

/** Coloca os eventos um depois do outro a partir de `inicio`. */
function emSequencia(eventos: Evento[], inicio: number): Evento[] {
  let t = inicio;
  return eventos.map((e) => {
    const novo = { ...e, inicio: t };
    t += e.duracao;
    return novo;
  });
}

/**
 * Acrescenta uma nota igual ao lado da escolhida. O tempo vem das pausas que houver
 * depois; sem pausa bastante, as duas dividem a duração da nota escolhida.
 */
export function adicionarNota(
  conteudo: Conteudo, c: number, i: number, onde: "antes" | "depois",
): Conteudo {
  const compasso = conteudo.compassos[c]!;
  const e = eventoEm(conteudo, c, i);
  if (!e.altura) throw new ErroMusical("Escolha uma nota para trocar esta pausa por ela.");
  recusarTercina(e);
  const nova: Evento = { ...e, digitacao: null, ligada: false };
  const par = (x: Evento, y: Evento) => (onde === "antes" ? [y, x] : [{ ...x, ligada: false }, y]);
  const antes = compasso.eventos.slice(0, i);
  const resto = compasso.eventos.slice(i + 1);
  const pausa = (x: Evento) => !x.altura && !ehQuialtera(x);
  if (resto.filter(pausa).reduce((s, x) => s + x.duracao, 0) >= e.duracao) {
    let falta = e.duracao;
    const eventos = emSequencia([...antes, ...par(e, nova)], 0);
    let t = e.inicio + 2 * e.duracao;
    for (const x of resto) {
      const tirar = pausa(x) ? Math.min(falta, x.duracao) : 0;
      falta -= tirar;
      const fim = t + x.duracao - tirar;
      eventos.push(...(tirar ? preencherComPausas(t, fim, compasso) : [{ ...x, inicio: t }]));
      t = fim;
    }
    return trocarEventos(conteudo, c, eventos);
  }
  const menor = FIGURAS[FIGURAS.indexOf(e.figura) + 1];
  if (!menor) throw new ErroMusical("Não há espaço para mais uma nota neste compasso.");
  const metade = { figura: menor, duracao: e.duracao / 2 };
  return trocarEventos(conteudo, c, emSequencia(
    [...antes, ...par({ ...e, ...metade }, { ...nova, ...metade }), ...resto], 0));
}

/** Tira a nota ou pausa e puxa as seguintes; o tempo que sobra vira pausa no fim. */
export function removerNota(conteudo: Conteudo, c: number, i: number): Conteudo {
  const compasso = conteudo.compassos[c]!;
  const e = eventoEm(conteudo, c, i);
  recusarTercina(e);
  return trocarEventos(conteudo, c, [
    ...emSequencia(compasso.eventos.filter((x) => x !== e), 0),
    ...preencherComPausas(compasso.duracao - e.duracao, compasso.duracao, compasso),
  ]);
}

export function alternarLigadura(conteudo: Conteudo, c: number, i: number): Conteudo {
  const e = eventoEm(conteudo, c, i);
  const novo = definirSom(conteudo, c, i, { ...e, ligada: !e.ligada });
  if (!e.ligada && !eventoEm(novo, c, i).ligada)
    throw new ErroMusical("A ligadura precisa de uma nota seguinte com a mesma altura.");
  return novo;
}

/** Divide o evento em três, ou junta a tercina de volta em um só. */
export function alternarTercina(conteudo: Conteudo, c: number, i: number): Conteudo {
  const compasso = conteudo.compassos[c]!;
  const e = eventoEm(conteudo, c, i);
  if (ehQuialtera(e)) {
    const grupo = agrupar(compasso.eventos).find((g) => g.includes(e))!;
    const total = grupo.reduce((s, x) => s + x.duracao, 0);
    const figura = FIGURAS.find((f) => ticksDaFigura(f) === total);
    if (!figura) throw new ErroMusical("Este grupo não pode ser desfeito aqui.");
    const primeiro = grupo[0]!;
    return trocarEventos(conteudo, c, [
      ...compasso.eventos.filter((x) => x.inicio < primeiro.inicio),
      {
        ...primeiro, figura, pontos: 0, quialtera: [1, 1], duracao: total,
        ligada: grupo.at(-1)!.ligada,
      },
      ...compasso.eventos.filter((x) => x.inicio >= primeiro.inicio + total),
    ]);
  }
  const menor = FIGURAS[FIGURAS.indexOf(e.figura) + 1];
  if (!menor || e.pontos > 0)
    throw new ErroMusical("A tercina precisa de uma figura sem ponto.");
  const duracao = ticksDaFigura(menor, 0, [3, 2]);
  const partes = [0, 1, 2].map((k): Evento => ({
    ...e, figura: menor, quialtera: [3, 2], duracao, inicio: e.inicio + k * duracao,
    ligada: k === 2 && e.ligada,
  }));
  return trocarEventos(conteudo, c, compasso.eventos.flatMap((x) => (x === e ? partes : [x])));
}

const inicioDoCompasso = (conteudo: Conteudo, c: number) =>
  conteudo.compassos.slice(0, c).reduce((s, x) => s + x.duracao, 0);

/** Insere um compasso vazio depois do compasso c. */
export function inserirCompasso(conteudo: Conteudo, c: number): Conteudo {
  const { setor } = conteudo.compassos[c]!;
  const novo = { ...compassoVazio(conteudo.compassos[c]!), ...(setor !== undefined && { setor }) };
  const ponto = inicioDoCompasso(conteudo, c + 1);
  return {
    ...conteudo,
    andamentos: conteudo.andamentos.map((a) =>
      a.tick >= ponto && a.tick > 0 ? { ...a, tick: a.tick + novo.duracao } : a),
    compassos: conferirLigaduras([
      ...conteudo.compassos.slice(0, c + 1), novo, ...conteudo.compassos.slice(c + 1),
    ]),
  };
}

export function removerCompasso(conteudo: Conteudo, c: number): Conteudo {
  if (conteudo.compassos.length === 1)
    throw new ErroMusical("A partitura precisa de pelo menos um compasso.");
  const inicio = inicioDoCompasso(conteudo, c);
  const { duracao } = conteudo.compassos[c]!;
  const compassos = conferirLigaduras(conteudo.compassos.filter((_, k) => k !== c));
  const total = compassos.reduce((s, x) => s + x.duracao, 0);
  // O último andamento do trecho removido continua valendo para o que vem depois.
  const porTick = new Map<number, Conteudo["andamentos"][number]>();
  for (const a of conteudo.andamentos) {
    const tick = a.tick < inicio ? a.tick : Math.max(inicio, a.tick - duracao);
    if (tick < total) porTick.set(tick, { ...a, tick });
  }
  return { ...conteudo, compassos, andamentos: [...porTick.values()] };
}

/** Muda a armadura de toda a partitura sem alterar a altura das notas. */
export function definirTonalidade(conteudo: Conteudo, quintas: number, modo: Modo): Conteudo {
  return {
    ...conteudo, compassos: conteudo.compassos.map((c) => ({ ...c, quintas, modo })),
  };
}

export function definirBpm(conteudo: Conteudo, bpm: number): Conteudo {
  return {
    ...conteudo, andamentos: conteudo.andamentos.map((a, k) => (k === 0 ? { ...a, bpm } : a)),
  };
}
