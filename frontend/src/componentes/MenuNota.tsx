import type { Acao } from "../editor/estado";
import { LETRAS, NOME_LETRA, nomeAltura } from "../musica/alturas";
import { FIGURAS, NOME_FIGURA, ehQuialtera, nomeDuracao } from "../musica/tempo";
import type { Evento } from "../musica/tipos";
import { IconeFigura } from "./IconeFigura";

/** O que dá para corrigir na nota ou pausa em que o usuário tocou. */
export function MenuNota({ evento, compasso, posicao, agir, aviso, aoFechar }: {
  evento: Evento; compasso: number; posicao: number; agir: (a: Acao) => void;
  aviso: string | null; aoFechar: () => void;
}) {
  const { altura } = evento;
  const nome = altura ? nomeAltura(altura) : "Pausa";
  const botao = (rotulo: string, acao: Acao, extra: { titulo?: string; ativo?: boolean } = {}) => (
    <button type="button" className="secundario" title={extra.titulo} aria-label={extra.titulo}
      aria-pressed={extra.ativo} onClick={() => agir(acao)}>{rotulo}</button>
  );
  return (
    <section className="painel menu-nota" aria-label="Corrigir nota">
      <div className="cabecalho">
        <h2>
          {nome}, {nomeDuracao(evento)}
          <span className="suave"> · compasso {compasso + 1}, {posicao + 1}ª figura</span>
        </h2>
        <button type="button" className="secundario" onClick={aoFechar}>Fechar</button>
      </div>
      {aviso && <p className="erro" role="alert">{aviso}</p>}
      <h3 id="menu-altura">{altura ? "Mudar a nota" : "Trocar a pausa por uma nota"}</h3>
      <div role="group" aria-labelledby="menu-altura">
        {LETRAS.map((l) => (
          <button key={l} type="button" className="secundario" aria-pressed={altura?.letra === l}
            onClick={() => agir({ tipo: "trocar", letra: l })}>{NOME_LETRA[l]}</button>
        ))}
      </div>
      {altura && (
        <div role="group" aria-label="Ajustar a altura">
          {botao("Subir", { tipo: "grau", passos: 1 }, { titulo: "Subir um grau" })}
          {botao("Descer", { tipo: "grau", passos: -1 }, { titulo: "Descer um grau" })}
          {botao("Oitava +", { tipo: "grau", passos: 7 }, { titulo: "Subir uma oitava" })}
          {botao("Oitava −", { tipo: "grau", passos: -7 }, { titulo: "Descer uma oitava" })}
          {botao("♭", { tipo: "acidente", alteracao: -1 }, { titulo: "Bemol", ativo: altura.alteracao === -1 })}
          {botao("♮", { tipo: "acidente", alteracao: 0 }, { titulo: "Natural", ativo: altura.alteracao === 0 })}
          {botao("♯", { tipo: "acidente", alteracao: 1 }, { titulo: "Sustenido", ativo: altura.alteracao === 1 })}
        </div>
      )}
      {altura && (
        <>
          <h3 id="menu-duracao">Mudar a duração</h3>
          <div role="group" aria-labelledby="menu-duracao">
            {FIGURAS.slice(0, 6).map((f) => (
              <button key={f} type="button" className="secundario" aria-label={NOME_FIGURA[f]}
                title={NOME_FIGURA[f]} aria-pressed={f === evento.figura}
                onClick={() => agir({ tipo: "figura", figura: f })}><IconeFigura figura={f} /></button>
            ))}
            {botao("Ponto", { tipo: "ponto" }, { ativo: evento.pontos > 0 })}
            {botao("Tercina", { tipo: "tercina" }, { ativo: ehQuialtera(evento) })}
            {botao("Ligar à próxima", { tipo: "ligadura" }, { ativo: evento.ligada })}
          </div>
          <h3 id="menu-adicionar">Adicionar nota</h3>
          <div role="group" aria-labelledby="menu-adicionar">
            {botao("+ Antes", { tipo: "adicionar", onde: "antes" }, { titulo: "Adicionar nota antes" })}
            {botao("+ Depois", { tipo: "adicionar", onde: "depois" }, { titulo: "Adicionar nota depois" })}
          </div>
          <p className="suave">
            A nota nova ocupa a pausa que vier depois. Sem pausa, divide o tempo com esta nota.
          </p>
        </>
      )}
      <h3 id="menu-tirar">Tirar</h3>
      <div role="group" aria-labelledby="menu-tirar">
        {altura && botao("Trocar por pausa", { tipo: "apagar" })}
        {botao(altura ? "Remover nota" : "Remover pausa", { tipo: "remover" })}
      </div>
      <p className="suave">Remover puxa as notas seguintes do compasso para o lugar dela.</p>
      <h3 id="menu-compasso">Compasso inteiro</h3>
      <div role="group" aria-labelledby="menu-compasso">
        {botao("Inserir compasso depois", { tipo: "inserirCompasso" })}
        {botao("Remover este compasso", { tipo: "removerCompasso" })}
      </div>
    </section>
  );
}
