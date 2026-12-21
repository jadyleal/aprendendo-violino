"""Consultas de partituras."""

import sqlite3
from typing import Literal

from pydantic import BaseModel


class ResumoPartitura(BaseModel):
    id: int
    titulo: str
    compositor: str | None
    origem: Literal["exemplo", "criada", "importada"]
    favorita: bool
    compassos: int
    notas: int
    bpm: float | None
    formula_compasso: str | None
    tonalidade_quintas: int | None
    tonalidade_modo: Literal["maior", "menor"] | None


def listar(con: sqlite3.Connection) -> list[ResumoPartitura]:
    linhas = con.execute(
        """
        SELECT s.id, s.title AS titulo, s.composer AS compositor, s.origin AS origem,
               s.favorite AS favorita,
               (SELECT count(*) FROM measure WHERE score_id = s.id) AS compassos,
               (SELECT count(*) FROM event e JOIN measure m ON m.id = e.measure_id
                 WHERE m.score_id = s.id AND e.kind = 'nota' AND e.tie_stop = 0) AS notas,
               (SELECT bpm FROM tempo_change WHERE score_id = s.id
                 ORDER BY tick LIMIT 1) AS bpm,
               p.time_beats || '/' || p.time_beat_type AS formula_compasso,
               p.key_fifths AS tonalidade_quintas, p.key_mode AS tonalidade_modo
          FROM score s
          LEFT JOIN measure p ON p.score_id = s.id AND p.idx = 0
         ORDER BY s.title COLLATE NOCASE, s.id
        """
    ).fetchall()
    return [ResumoPartitura(**dict(linha)) for linha in linhas]
