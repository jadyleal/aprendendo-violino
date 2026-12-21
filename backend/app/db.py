"""Conexão SQLite e migrações numeradas (PRAGMA user_version guarda a versão)."""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

PASTA_MIGRACOES = Path(__file__).parent / "migrations"


@contextmanager
def conectar(caminho: Path) -> Iterator[sqlite3.Connection]:
    """Abre uma conexão; confirma ao sair ou desfaz tudo em caso de erro."""
    # O FastAPI pode criar, usar e fechar a conexão em threads diferentes. É seguro:
    # cada pedido tem a sua e nunca a usa em paralelo.
    con = sqlite3.connect(caminho, timeout=10, check_same_thread=False)
    try:
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys = ON")
        with con:
            yield con
    finally:
        con.close()


def migrar(caminho: Path, pasta: Path = PASTA_MIGRACOES) -> int:
    """Aplica as migrações pendentes, cada uma em sua transação."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    arquivos = sorted(pasta.glob("[0-9][0-9][0-9]_*.sql"))
    with conectar(caminho) as con:
        con.execute("PRAGMA journal_mode = WAL")
        versao = con.execute("PRAGMA user_version").fetchone()[0]
        ultima = int(arquivos[-1].name[:3]) if arquivos else 0
        if versao > ultima:
            raise RuntimeError(
                f"O banco está na versão {versao}, mais nova que a aplicação ({ultima})."
            )
        for arquivo in arquivos:
            numero = int(arquivo.name[:3])
            if numero <= versao:
                continue
            sql = arquivo.read_text(encoding="utf-8")
            try:
                con.executescript(
                    f"BEGIN;\n{sql}\nPRAGMA user_version = {numero};\nCOMMIT;"
                )
            except sqlite3.Error:
                if con.in_transaction:
                    con.rollback()
                raise
            versao = numero
    return versao
