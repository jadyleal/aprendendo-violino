"""Histórico de treino e ponto de retomada."""

import sqlite3
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .partituras import NaoEncontrada

MAX_LISTADAS = 500
AGORA = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"


class Trecho(BaseModel):
    """Compassos repetidos, a partir de 0, inclusive."""

    model_config = ConfigDict(extra="forbid")
    de: int = Field(ge=0, le=5000)
    ate: int = Field(ge=0, le=5000)

    @model_validator(mode="after")
    def _em_ordem(self) -> Self:
        if self.ate < self.de:
            raise ValueError("o trecho termina antes de começar")
        return self


class DadosSessao(BaseModel):
    model_config = ConfigDict(extra="forbid")
    partitura: int
    segundos: int = Field(ge=0, le=86400)
    velocidade: int = Field(ge=25, le=150)
    modo: Literal["continuo", "passo"]
    trecho: Trecho | None
    compasso: int | None = Field(ge=0, le=5000)


class Sessao(BaseModel):
    id: str
    #: Nula se a partitura foi apagada.
    partitura: int | None
    titulo: str
    inicio: str
    segundos: int
    velocidade: int
    modo: Literal["continuo", "passo"]
    trecho: Trecho | None


class Historico(BaseModel):
    total_segundos: int
    total_sessoes: int
    #: As mais recentes primeiro, até MAX_LISTADAS.
    sessoes: list[Sessao]


class Retomada(BaseModel):
    compasso: int | None


def gravar(con: sqlite3.Connection, sessao_id: str, d: DadosSessao) -> None:
    """Cria ou atualiza. O aparelho reenvia a mesma sessão enquanto o treino dura."""
    s = con.execute("SELECT title FROM score WHERE id = ?", (d.partitura,)).fetchone()
    if s is None:
        raise NaoEncontrada
    # O início vem do relógio do servidor: o do celular pode estar errado.
    # Um envio atrasado, com menos tempo, não desfaz o mais novo.
    con.execute(
        f"""INSERT INTO practice_session (id, score_id, title, started_at, updated_at,
                   active_seconds, speed, mode, loop_from, loop_to, last_measure)
            VALUES (:id, :partitura, :titulo,
                    strftime('%Y-%m-%dT%H:%M:%SZ', 'now', :recuo), {AGORA},
                    :segundos, :velocidade, :modo, :de, :ate, :compasso)
            ON CONFLICT (id) DO UPDATE SET
                   updated_at = excluded.updated_at, active_seconds = excluded.active_seconds,
                   speed = excluded.speed, mode = excluded.mode, loop_from = excluded.loop_from,
                   loop_to = excluded.loop_to, last_measure = excluded.last_measure
             WHERE excluded.active_seconds >= active_seconds
               AND score_id = excluded.score_id""",
        {
            "id": sessao_id, "partitura": d.partitura, "titulo": s["title"],
            "recuo": f"-{d.segundos} seconds", "segundos": d.segundos,
            "velocidade": d.velocidade, "modo": d.modo, "compasso": d.compasso,
            "de": d.trecho and d.trecho.de, "ate": d.trecho and d.trecho.ate,
        },
    )


def historico(con: sqlite3.Connection) -> Historico:
    total = con.execute(
        "SELECT coalesce(sum(active_seconds), 0), count(*) FROM practice_session").fetchone()
    return Historico(
        total_segundos=total[0], total_sessoes=total[1],
        sessoes=[
            Sessao(
                id=s["id"], partitura=s["score_id"], titulo=s["titulo"], inicio=s["started_at"],
                segundos=s["active_seconds"], velocidade=s["speed"], modo=s["mode"],
                trecho=None if s["loop_from"] is None
                else Trecho(de=s["loop_from"], ate=s["loop_to"]),
            )
            for s in con.execute(
                """SELECT p.*, coalesce(s.title, p.title) AS titulo
                     FROM practice_session p LEFT JOIN score s ON s.id = p.score_id
                    ORDER BY p.started_at DESC, p.rowid DESC LIMIT ?""", (MAX_LISTADAS,))
        ],
    )


def retomada(con: sqlite3.Connection, score_id: int) -> Retomada:
    s = con.execute(
        """SELECT last_measure FROM practice_session WHERE score_id = ?
            ORDER BY updated_at DESC, rowid DESC LIMIT 1""", (score_id,)).fetchone()
    return Retomada(compasso=s and s["last_measure"])
