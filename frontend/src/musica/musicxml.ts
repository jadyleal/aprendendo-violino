/** Gera MusicXML a partir dos eventos. Usado para desenhar a partitura. */

import { nomeCorda, type NotaDigitada } from "./digitacao";
import { FIGURAS, TICKS_SEMINIMA, agrupar, ehQuialtera, ticksDaFigura } from "./tempo";
import type { Conteudo, Corda, Evento } from "./tipos";

const TIPO_XML = ["whole", "half", "quarter", "eighth", "16th", "32nd", "64th"];

const escapar = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Dedo com seta quando ele fica fora do lugar mais comum. */
export function textoDedo({ digitacao: d }: NotaDigitada): string {
  if (!d) return "?";
  return `${d.dedo}${d.variante === "baixo" ? "↓" : d.variante === "alto" ? "↑" : ""}`;
}

function andamentoXml(bpm: number, pulso: number): string {
  for (const pontos of [0, 1]) {
    const k = FIGURAS.findIndex((f) => ticksDaFigura(f, pontos) === pulso);
    if (k >= 0)
      return `<direction placement="above"><direction-type><metronome><beat-unit>${TIPO_XML[k]}`
        + `</beat-unit>${pontos ? "<beat-unit-dot/>" : ""}<per-minute>${bpm}</per-minute>`
        + "</metronome></direction-type></direction>";
  }
  return "";
}

export function gerarMusicXml(
  conteudo: Conteudo, digitacoes: (NotaDigitada | null)[][] = [], primeiro = 1,
): string {
  let absoluto = 0;
  let vemLigada = false;
  let cordaAnterior: Corda | null = null;
  let posicaoAnterior = 1;
  let formula = "";
  let armadura = "";

  const compassos = conteudo.compassos.map((c, m) => {
    let xml = "";
    const novaArmadura = `<key><fifths>${c.quintas}</fifths><mode>${c.modo === "maior" ? "major" : "minor"}</mode></key>`;
    const novaFormula = `<time><beats>${c.tempos}</beats><beat-type>${c.unidade}</beat-type></time>`;
    const atributos = (m === 0 ? `<divisions>${TICKS_SEMINIMA}</divisions>` : "")
      + (novaArmadura !== armadura ? novaArmadura : "")
      + (novaFormula !== formula ? novaFormula : "")
      + (m === 0 ? "<clef><sign>G</sign><line>2</line></clef>" : "");
    if (atributos) xml += `<attributes>${atributos}</attributes>`;
    armadura = novaArmadura;
    formula = novaFormula;

    const grupos = agrupar(c.eventos);
    const primeiros = new Set(grupos.map((g) => g[0]));
    const ultimos = new Set(grupos.map((g) => g.at(-1)));

    c.eventos.forEach((e: Evento, i) => {
      for (const a of conteudo.andamentos)
        if (a.tick >= absoluto + e.inicio && a.tick < absoluto + e.inicio + e.duracao)
          xml += andamentoXml(a.bpm, a.pulso);
      const nota = digitacoes[m]?.[i] ?? null;
      xml += "<note>";
      if (e.altura) {
        const { letra, alteracao, oitava } = e.altura;
        xml += `<pitch><step>${letra}</step>${alteracao ? `<alter>${alteracao}</alter>` : ""}<octave>${oitava}</octave></pitch>`;
      } else {
        xml += e.duracao === c.duracao ? '<rest measure="yes"/>' : "<rest/>";
      }
      xml += `<duration>${e.duracao}</duration>`;
      if (vemLigada) xml += '<tie type="stop"/>';
      if (e.ligada) xml += '<tie type="start"/>';
      xml += `<voice>1</voice><type>${TIPO_XML[FIGURAS.indexOf(e.figura)]}</type>${"<dot/>".repeat(e.pontos)}`;
      const quialtera = ehQuialtera(e);
      if (quialtera)
        xml += `<time-modification><actual-notes>${e.quialtera[0]}</actual-notes><normal-notes>${e.quialtera[1]}</normal-notes></time-modification>`;
      let notacoes = "";
      if (vemLigada) notacoes += '<tied type="stop"/>';
      if (e.ligada) notacoes += '<tied type="start"/>';
      if (quialtera && primeiros.has(e)) notacoes += '<tuplet type="start" bracket="yes"/>';
      if (quialtera && ultimos.has(e)) notacoes += '<tuplet type="stop"/>';
      if (nota && !vemLigada)
        notacoes += `<technical><fingering placement="above">${textoDedo(nota)}</fingering></technical>`;
      if (notacoes) xml += `<notations>${notacoes}</notations>`;
      const corda = nota?.digitacao?.corda ?? null;
      const posicao = nota?.digitacao?.posicao ?? posicaoAnterior;
      // Embaixo da nota, só o que mudou: a corda, a posição da mão ou as duas.
      const mudou = [
        corda && corda !== cordaAnterior ? nomeCorda(corda) : "",
        posicao !== posicaoAnterior ? `${posicao}ª` : "",
      ].filter(Boolean).join(" ");
      if (mudou) xml += `<lyric number="1"><syllabic>single</syllabic><text>${mudou}</text></lyric>`;
      if (corda) cordaAnterior = corda;
      posicaoAnterior = posicao;
      xml += "</note>";
      vemLigada = e.ligada;
    });
    if (m === conteudo.compassos.length - 1)
      xml += '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
    absoluto += c.duracao;
    return `<measure number="${m + primeiro}">${xml}</measure>`;
  });

  return '<?xml version="1.0" encoding="UTF-8"?>'
    + '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">'
    + `<score-partwise version="4.0"><work><work-title>${escapar(conteudo.titulo)}</work-title></work>`
    + '<part-list><score-part id="P1"><part-name>Violino</part-name></score-part></part-list>'
    + `<part id="P1">${compassos.join("")}</part></score-partwise>`;
}
