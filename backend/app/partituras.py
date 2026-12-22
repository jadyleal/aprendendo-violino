"""Leitura e gravação de partituras.

Confere a estrutura (compassos completos, ligaduras coerentes). As regras de
digitação e edição ficam no motor musical, em frontend/src/musica.
"""

import sqlite3
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

TICKS_SEMIBREVE = 40320
FIGURAS = ("semibreve", "minima", "seminima", "colcheia", "semicolcheia", "fusa", "semifusa")
SEMITONS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
MAX_REVISOES = 50

Origem = Literal["exemplo", "criada", "importada"]
Modo = Literal["maior", "menor"]


class Modelo(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Altura(Modelo):
    letra: Literal["C", "D", "E", "F", "G", "A", "B"]
    alteracao: int = Field(ge=-2, le=2)
    oitava: int = Field(ge=0, le=9)

    @property
    def midi(self) -> int:
        return (self.oitava + 1) * 12 + SEMITONS[self.letra] + self.alteracao


class Digitacao(Modelo):
    corda: Literal["sol", "re", "la", "mi"]
    dedo: int = Field(ge=0, le=4)
    posicao: int = Field(ge=1, le=12)
    variante: Literal["baixo", "normal", "alto"] | None

    @model_validator(mode="after")
    def _solta_sem_variante(self) -> Self:
        if (self.dedo == 0) != (self.variante is None):
            raise ValueError("só a corda solta fica sem variante")
        return self


class Evento(Modelo):
    inicio: int = Field(ge=0)
    duracao: int = Field(gt=0)
    tipo: Literal["nota", "pausa"]
    altura: Altura | None
    figura: Literal[FIGURAS]
    pontos: int = Field(ge=0, le=3)
    quialtera: tuple[Annotated[int, Field(ge=1, le=64)], Annotated[int, Field(ge=1, le=64)]]
    ligada: bool
    digitacao: Digitacao | None

    @model_validator(mode="after")
    def _coerente(self) -> Self:
        if (self.tipo == "nota") != (self.altura is not None):
            raise ValueError("notas têm altura e pausas não")
        if self.tipo == "pausa" and (self.ligada or self.digitacao):
            raise ValueError("pausas não têm ligadura nem digitação")
        # base * (2 - 1/2^pontos) * normal / atual, sem frações
        base = TICKS_SEMIBREVE >> FIGURAS.index(self.figura)
        atual, normal = self.quialtera
        if self.duracao * atual << self.pontos != base * ((2 << self.pontos) - 1) * normal:
            raise ValueError("a duração não corresponde à figura")
        return self


class Compasso(Modelo):
    tempos: int = Field(ge=1, le=32)
    unidade: Literal[1, 2, 4, 8, 16, 32]
    quintas: int = Field(ge=-7, le=7)
    modo: Modo
    duracao: int = Field(gt=0)
    eventos: list[Evento] = Field(min_length=1, max_length=512)

    @model_validator(mode="after")
    def _completo(self) -> Self:
        if self.duracao > self.tempos * TICKS_SEMIBREVE // self.unidade:
            raise ValueError("o compasso é maior que sua fórmula")
        fim = 0
        for e in self.eventos:
            if e.inicio != fim:
                raise ValueError("há espaço ou sobreposição entre os eventos")
            fim += e.duracao
        if fim != self.duracao:
            raise ValueError("os eventos não completam o compasso")
        return self


class Andamento(Modelo):
    tick: int = Field(ge=0)
    bpm: float = Field(ge=10, le=400)
    pulso: int = Field(gt=0, le=2 * TICKS_SEMIBREVE)


Titulo = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Compositor = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class Conteudo(Modelo):
    titulo: Titulo
    compositor: Compositor | None
    andamentos: list[Andamento] = Field(min_length=1, max_length=1000)
    compassos: list[Compasso] = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def _coerente(self) -> Self:
        ticks = [a.tick for a in self.andamentos]
        if ticks[0] != 0 or any(a >= b for a, b in zip(ticks, ticks[1:])):
            raise ValueError("os andamentos devem começar em 0 e estar em ordem")
        eventos = [e for c in self.compassos for e in c.eventos]
        for e, proximo in zip(eventos, [*eventos[1:], None]):
            if e.ligada and not (
                e.altura and proximo and proximo.altura and proximo.altura.midi == e.altura.midi
            ):
                raise ValueError("a ligadura precisa de uma nota seguinte com a mesma altura")
        return self


class Alteracao(Conteudo):
    """Conteúdo novo e a revisão em que ele se baseou."""

    revisao: int


class Partitura(Conteudo):
    id: int
    revisao: int
    origem: Origem
    #: Importação com os arquivos originais, se houver.
    importacao: int | None = None
    #: Tom escolhido para tocar, em quintas. O conteúdo está sempre no tom original.
    tom: int | None = None


class ResumoPartitura(BaseModel):
    id: int
    titulo: str
    compositor: str | None
    origem: Origem
    favorita: bool
    compassos: int
    notas: int
    bpm: float | None
    formula_compasso: str | None
    tonalidade_quintas: int | None
    tonalidade_modo: Modo | None
    tom: int | None
    segundos_treinados: int
    ultimo_treino: str | None
    #: Compasso (a partir de 0) em que o último treino parou.
    retomar_compasso: int | None


class NaoEncontrada(Exception):
    pass


class ConflitoRevisao(Exception):
    pass


def listar(con: sqlite3.Connection) -> list[ResumoPartitura]:
    linhas = con.execute(
        """
        SELECT s.id, s.title AS titulo, s.composer AS compositor, s.origin AS origem,
               s.favorite AS favorita, s.play_fifths AS tom,
               (SELECT count(*) FROM measure WHERE score_id = s.id) AS compassos,
               (SELECT count(*) FROM event e JOIN measure m ON m.id = e.measure_id
                 WHERE m.score_id = s.id AND e.kind = 'nota' AND e.tie_stop = 0) AS notas,
               (SELECT bpm FROM tempo_change WHERE score_id = s.id
                 ORDER BY tick LIMIT 1) AS bpm,
               p.time_beats || '/' || p.time_beat_type AS formula_compasso,
               p.key_fifths AS tonalidade_quintas, p.key_mode AS tonalidade_modo,
               (SELECT coalesce(sum(active_seconds), 0) FROM practice_session
                 WHERE score_id = s.id) AS segundos_treinados,
               t.updated_at AS ultimo_treino, t.last_measure AS retomar_compasso
          FROM score s
          LEFT JOIN measure p ON p.score_id = s.id AND p.idx = 0
          LEFT JOIN practice_session t ON t.rowid = (
               SELECT rowid FROM practice_session WHERE score_id = s.id
                ORDER BY updated_at DESC, rowid DESC LIMIT 1)
         ORDER BY s.title COLLATE NOCASE, s.id
        """
    ).fetchall()
    return [ResumoPartitura(**dict(linha)) for linha in linhas]


def ler(con: sqlite3.Connection, score_id: int) -> Partitura:
    s = con.execute("SELECT * FROM score WHERE id = ?", (score_id,)).fetchone()
    if s is None:
        raise NaoEncontrada
    eventos: dict[int, list[Evento]] = {}
    for e in con.execute(
        """SELECT e.*, f.string, f.finger, f.position, f.variant
             FROM event e JOIN measure m ON m.id = e.measure_id
             LEFT JOIN fingering f ON f.event_id = e.id
            WHERE m.score_id = ? ORDER BY m.idx, e.onset_ticks""",
        (score_id,),
    ):
        eventos.setdefault(e["measure_id"], []).append(Evento(
            inicio=e["onset_ticks"], duracao=e["duration_ticks"], tipo=e["kind"],
            altura=Altura(letra=e["step"], alteracao=e["alter_semitones"], oitava=e["octave"])
            if e["step"] else None,
            figura=e["note_type"], pontos=e["dots"],
            quialtera=(e["tuplet_actual"], e["tuplet_normal"]), ligada=bool(e["tie_start"]),
            digitacao=Digitacao(corda=e["string"], dedo=e["finger"], posicao=e["position"],
                                variante=e["variant"]) if e["string"] else None,
        ))
    return Partitura(
        id=s["id"], revisao=s["revision"], origem=s["origin"], titulo=s["title"],
        importacao=next((j["id"] for j in con.execute(
            "SELECT id FROM import_job WHERE score_id = ?", (score_id,))), None),
        compositor=s["composer"], tom=s["play_fifths"],
        andamentos=[
            Andamento(tick=a["tick"], bpm=a["bpm"], pulso=a["beat_ticks"])
            for a in con.execute(
                "SELECT * FROM tempo_change WHERE score_id = ? ORDER BY tick", (score_id,))
        ],
        compassos=[
            Compasso(tempos=m["time_beats"], unidade=m["time_beat_type"], quintas=m["key_fifths"],
                     modo=m["key_mode"], duracao=m["length_ticks"], eventos=eventos[m["id"]])
            for m in con.execute(
                "SELECT * FROM measure WHERE score_id = ? ORDER BY idx", (score_id,)).fetchall()
        ],
    )


def _gravar_musica(con: sqlite3.Connection, score_id: int, c: Conteudo) -> None:
    con.executemany(
        "INSERT INTO tempo_change (score_id, tick, bpm, beat_ticks) VALUES (?, ?, ?, ?)",
        [(score_id, a.tick, a.bpm, a.pulso) for a in c.andamentos],
    )
    vem_ligada = False
    for idx, m in enumerate(c.compassos):
        measure_id = con.execute(
            """INSERT INTO measure (score_id, idx, time_beats, time_beat_type, key_fifths,
                                    key_mode, length_ticks) VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (score_id, idx, m.tempos, m.unidade, m.quintas, m.modo, m.duracao),
        ).lastrowid
        for e in m.eventos:
            a, d = e.altura, e.digitacao
            event_id = con.execute(
                """INSERT INTO event (measure_id, onset_ticks, duration_ticks, kind, step,
                       alter_semitones, octave, pitch_midi, note_type, dots, tuplet_actual,
                       tuplet_normal, tie_start, tie_stop)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (measure_id, e.inicio, e.duracao, e.tipo, a and a.letra, a and a.alteracao,
                 a and a.oitava, a and a.midi, e.figura, e.pontos, *e.quialtera, e.ligada,
                 vem_ligada),
            ).lastrowid
            vem_ligada = e.ligada
            if d:
                con.execute(
                    """INSERT INTO fingering (event_id, string, finger, position, variant)
                       VALUES (?, ?, ?, ?, ?)""",
                    (event_id, d.corda, d.dedo, d.posicao, d.variante),
                )


def criar(con: sqlite3.Connection, c: Conteudo, origem: Origem = "criada") -> Partitura:
    score_id = con.execute(
        "INSERT INTO score (title, composer, origin) VALUES (?, ?, ?)",
        (c.titulo, c.compositor, origem),
    ).lastrowid
    _gravar_musica(con, score_id, c)
    return ler(con, score_id)


def alterar(con: sqlite3.Connection, score_id: int, nova: Alteracao) -> Partitura:
    # Trava a escrita antes de ler: dois aparelhos não salvam sobre a mesma revisão.
    con.execute("BEGIN IMMEDIATE")
    atual = ler(con, score_id)
    if atual.revisao != nova.revisao:
        raise ConflitoRevisao
    con.execute(
        "INSERT INTO score_revision (score_id, revision, content) VALUES (?, ?, ?)",
        (score_id, atual.revisao, atual.model_dump_json(
            exclude={"id", "revisao", "origem", "importacao", "tom"})),
    )
    con.execute("DELETE FROM score_revision WHERE score_id = ? AND revision <= ?",
                (score_id, atual.revisao - MAX_REVISOES))
    con.execute(
        """UPDATE score SET title = ?, composer = ?, revision = revision + 1,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?""",
        (nova.titulo, nova.compositor, score_id),
    )
    con.execute("DELETE FROM measure WHERE score_id = ?", (score_id,))
    con.execute("DELETE FROM tempo_change WHERE score_id = ?", (score_id,))
    _gravar_musica(con, score_id, nova)
    return ler(con, score_id)


def favoritar(con: sqlite3.Connection, score_id: int, favorita: bool) -> None:
    if con.execute("UPDATE score SET favorite = ? WHERE id = ?",
                   (favorita, score_id)).rowcount == 0:
        raise NaoEncontrada


def escolher_tom(con: sqlite3.Connection, score_id: int, quintas: int | None) -> None:
    if con.execute("UPDATE score SET play_fifths = ? WHERE id = ?",
                   (quintas, score_id)).rowcount == 0:
        raise NaoEncontrada


def apagar(con: sqlite3.Connection, score_id: int) -> None:
    if con.execute("DELETE FROM score WHERE id = ?", (score_id,)).rowcount == 0:
        raise NaoEncontrada
