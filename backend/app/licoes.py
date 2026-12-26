"""Estrelas da teoria: cada lição acende depois de acertos seguidos nos exercícios."""

import sqlite3
from typing import Literal

from pydantic import BaseModel, ConfigDict

#: Acertos seguidos para acender: chutar quatro opções cinco vezes dá 1 chance em 1024.
META = 5

Topico = Literal["pauta", "violino", "ritmo", "compasso", "tonalidade", "escalas"]


class Resposta(BaseModel):
    model_config = ConfigDict(extra="forbid")
    certa: bool


class Licao(BaseModel):
    topico: str
    #: Acertos seguidos, de 0 a META.
    seguidas: int
    acesa: bool


def _licao(r: sqlite3.Row) -> Licao:
    return Licao(topico=r["topic"], seguidas=r["streak"], acesa=r["lit_at"] is not None)


def listar(con: sqlite3.Connection) -> list[Licao]:
    """Só as que já têm resposta."""
    return [_licao(r) for r in con.execute("SELECT * FROM lesson ORDER BY topic")]


def responder(con: sqlite3.Connection, topico: Topico, certa: bool) -> Licao:
    con.execute("INSERT INTO lesson (topic) VALUES (?) ON CONFLICT DO NOTHING", (topico,))
    # Depois de acesa, errar treinando não tira a estrela.
    con.execute(
        """UPDATE lesson SET streak = CASE WHEN :certa THEN streak + 1 ELSE 0 END
            WHERE topic = :topico AND lit_at IS NULL""", {"certa": certa, "topico": topico})
    con.execute(
        """UPDATE lesson SET lit_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
            WHERE topic = ? AND lit_at IS NULL AND streak >= ?""", (topico, META))
    return _licao(con.execute("SELECT * FROM lesson WHERE topic = ?", (topico,)).fetchone())
