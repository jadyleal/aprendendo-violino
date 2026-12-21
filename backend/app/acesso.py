"""PIN de acesso pela rede. O próprio computador (loopback) não precisa de PIN."""

import hashlib
import hmac
import ipaddress
import secrets
import sqlite3
import threading
import time

COOKIE = "violino_acesso"
VALIDADE_SEGUNDOS = 180 * 24 * 3600
MAX_FALHAS = 5
BLOQUEIO_SEGUNDOS = 60


def eh_local(ip: str | None) -> bool:
    try:
        return ipaddress.ip_address(ip or "").is_loopback
    except ValueError:
        return False


def obter_pin(con: sqlite3.Connection) -> str:
    """Devolve o PIN, sorteando um de 6 dígitos no primeiro uso."""
    con.execute(
        "INSERT OR IGNORE INTO setting (key, value) VALUES ('pin', ?)",
        (f"{secrets.randbelow(10**6):06d}",),
    )
    return con.execute("SELECT value FROM setting WHERE key = 'pin'").fetchone()[0]


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def criar_sessao(con: sqlite3.Connection) -> str:
    agora = int(time.time())
    token = secrets.token_urlsafe(32)
    con.execute("DELETE FROM access_session WHERE expires_at <= ?", (agora,))
    con.execute(
        "INSERT INTO access_session (token_hash, expires_at) VALUES (?, ?)",
        (_hash(token), agora + VALIDADE_SEGUNDOS),
    )
    return token


def sessao_valida(con: sqlite3.Connection, token: str | None) -> bool:
    if not token:
        return False
    return (
        con.execute(
            "SELECT 1 FROM access_session WHERE token_hash = ? AND expires_at > ?",
            (_hash(token), int(time.time())),
        ).fetchone()
        is not None
    )


class LimitadorPin:
    """Bloqueio após tentativas erradas. É global: trocar de IP não ajuda."""

    def __init__(self) -> None:
        self._falhas = 0
        self._bloqueado_ate = 0.0
        self._trava = threading.Lock()

    def tentar(self, informado: str, correto: str) -> tuple[bool, int]:
        """Devolve (acertou, segundos de bloqueio restantes)."""
        with self._trava:
            agora = time.monotonic()
            if agora < self._bloqueado_ate:
                return False, int(self._bloqueado_ate - agora) + 1
            if hmac.compare_digest(informado.encode(), correto.encode()):
                self._falhas = 0
                return True, 0
            self._falhas += 1
            if self._falhas >= MAX_FALHAS:
                self._falhas = 0
                self._bloqueado_ate = agora + BLOQUEIO_SEGUNDOS
                return False, BLOQUEIO_SEGUNDOS
            return False, 0
