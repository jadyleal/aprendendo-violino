"""Cópia de segurança: um arquivo .zip com o banco e os originais importados."""

import json
import re
import shutil
import sqlite3
import tempfile
import threading
import zipfile
import zlib
from collections.abc import Iterator
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path

from pydantic import BaseModel

from . import acesso
from .db import conectar, migrar

FORMATO = 1
MANIFESTO = "manifesto.json"
BANCO = "violino.db"
#: Só estes arquivos entram e saem; qualquer outro nome no .zip é ignorado.
ARQUIVO = re.compile(r"importacoes/([1-9]\d{0,9})/pagina_(\d{1,2})/"
                     r"(?:original|visualizacao\.jpg|leituras\.json|linhas\.json|linha_\d{2}\.png)")
MAX_BYTES = 4_000_000_000
MAX_DESCOMPACTADO = 8_000_000_000
FOLGA_EM_DISCO = 200_000_000
COPIAS_AUTOMATICAS = 5

NAO_E_COPIA = "Este arquivo não é uma cópia de segurança do Aprendendo Violino, ou está danificado."


class ErroCopia(Exception):
    def __init__(self, codigo: int, mensagem: str) -> None:
        super().__init__(mensagem)
        self.codigo = codigo


class Restaurada(BaseModel):
    musicas: int
    #: Onde ficou guardado o que havia antes, a partir da pasta de dados.
    anterior: str


@contextmanager
def _abrir(caminho: Path) -> Iterator[sqlite3.Connection]:
    with closing(sqlite3.connect(caminho)) as con:
        yield con


def criar(banco: Path, destino: Path) -> None:
    """Grava a cópia em `destino`. Pode ser feita com a aplicação em uso."""
    with tempfile.TemporaryDirectory(dir=destino.parent) as pasta:
        copia = Path(pasta) / BANCO
        with conectar(banco) as con, _abrir(copia) as nova:
            con.backup(nova)
            nova.execute("PRAGMA journal_mode = DELETE")
            # O PIN e os aparelhos liberados são deste computador, não das músicas.
            with nova:
                nova.execute("DELETE FROM access_session")
                nova.execute("DELETE FROM setting WHERE key = 'pin'")
            nova.execute("VACUUM")  # Apaga de fato o que foi removido.
            importacoes = [i for (i,) in nova.execute("SELECT id FROM import_job")]
        with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr(MANIFESTO, json.dumps({
                "aplicacao": "aprendendo-violino", "formato": FORMATO,
                "criada_em": datetime.now().astimezone().isoformat(timespec="seconds"),
            }))
            z.write(copia, BANCO)
            for job in importacoes:
                raiz = banco.parent / "importacoes" / str(job)
                for arquivo in sorted(raiz.glob("pagina_*/*")):
                    nome = arquivo.relative_to(banco.parent).as_posix()
                    if not ARQUIVO.fullmatch(nome):
                        continue
                    try:
                        z.write(arquivo, nome)
                    except FileNotFoundError:
                        pass  # Excluída durante a cópia.


_restaurando = threading.Lock()


def restaurar(banco: Path, arquivo: Path) -> Restaurada:
    """Substitui tudo pelo conteúdo da cópia. Em caso de erro, nada muda."""
    if not _restaurando.acquire(blocking=False):
        raise ErroCopia(409, "Outra restauração está em andamento.")
    try:
        with tempfile.TemporaryDirectory(
            prefix="restauracao-", dir=banco.parent, ignore_cleanup_errors=True) as pasta:
            return _restaurar(banco, arquivo, Path(pasta))
    finally:
        _restaurando.release()


def _restaurar(banco: Path, arquivo: Path, pasta: Path) -> Restaurada:
    _extrair(arquivo, pasta)
    nova = pasta / BANCO
    _conferir(nova, pasta)
    with conectar(banco) as con:
        if con.execute("SELECT 1 FROM import_job WHERE status IN ('na_fila', 'processando')").fetchone():
            raise ErroCopia(409, "Uma foto está sendo lida. Espere terminar e tente de novo.")
        aparelhos = [tuple(a) for a in con.execute("SELECT token_hash, expires_at FROM access_session")]
        pin = acesso.obter_pin(con)
    with conectar(nova) as con:
        con.execute("DELETE FROM access_session")
        con.executemany("INSERT INTO access_session (token_hash, expires_at) VALUES (?, ?)", aparelhos)
        con.execute("INSERT OR REPLACE INTO setting (key, value) VALUES ('pin', ?)", (pin,))
        con.execute("DELETE FROM import_job WHERE status = 'recebendo'")
        con.execute("""UPDATE import_job SET status = 'falhou',
                              error = 'A leitura foi interrompida. Tente de novo.'
                        WHERE status IN ('na_fila', 'processando')""")
        musicas = con.execute("SELECT count(*) FROM score").fetchone()[0]

    guardadas = banco.parent / "copias"
    guardadas.mkdir(exist_ok=True)
    anterior = guardadas / f"antes-de-restaurar-{datetime.now():%Y%m%d-%H%M%S-%f}.zip"
    criar(banco, anterior)

    atual, antiga, extraida = banco.parent / "importacoes", pasta / "antiga", pasta / "importacoes"
    extraida.mkdir(exist_ok=True)
    try:
        if atual.exists():
            atual.rename(antiga)
        extraida.rename(atual)
        # A cópia para o banco em uso é uma transação só: vale inteira ou não vale.
        with _abrir(nova) as origem, conectar(banco) as destino:
            origem.backup(destino)
    except (OSError, sqlite3.Error) as erro:
        if antiga.exists():
            if atual.exists():
                atual.rename(extraida)
            antiga.rename(atual)
        raise ErroCopia(503, "Há arquivos em uso. Nada foi alterado; tente de novo.") from erro
    for velha in sorted(guardadas.glob("antes-de-restaurar-*.zip"))[:-COPIAS_AUTOMATICAS]:
        velha.unlink(missing_ok=True)
    return Restaurada(musicas=musicas, anterior=anterior.relative_to(banco.parent).as_posix())


def _extrair(arquivo: Path, pasta: Path) -> None:
    try:
        with zipfile.ZipFile(arquivo) as z:
            manifesto = json.loads(z.read(MANIFESTO)) if z.getinfo(MANIFESTO).file_size < 10_000 else {}
            if not isinstance(manifesto, dict) or manifesto.get("aplicacao") != "aprendendo-violino":
                raise ErroCopia(422, NAO_E_COPIA)
            if manifesto.get("formato") != FORMATO:
                raise ErroCopia(422, "Esta cópia foi feita por outra versão do aplicativo.")
            itens = [z.getinfo(BANCO)] + [i for i in z.infolist() if ARQUIVO.fullmatch(i.filename)]
            total = sum(i.file_size for i in itens)
            if total > MAX_DESCOMPACTADO:
                raise ErroCopia(413, "Esta cópia é grande demais.")
            if total + FOLGA_EM_DISCO > shutil.disk_usage(pasta).free:
                raise ErroCopia(507, "Não há espaço livre suficiente no computador.")
            for item in itens:
                destino = pasta / item.filename  # Nome já conferido pela expressão ARQUIVO.
                destino.parent.mkdir(parents=True, exist_ok=True)
                with z.open(item) as origem, destino.open("wb") as saida:
                    shutil.copyfileobj(origem, saida)
    except (zipfile.BadZipFile, KeyError, ValueError, EOFError, NotImplementedError,
            RuntimeError, zlib.error) as erro:
        raise ErroCopia(422, NAO_E_COPIA) from erro


def _estrutura(con: sqlite3.Connection) -> set[tuple]:
    return {tuple(x) for x in con.execute(
        "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")}


def _conferir(nova: Path, pasta: Path) -> None:
    """Recusa bancos danificados, alheios ou de uma versão mais nova."""
    try:
        with _abrir(nova) as con:
            versao = con.execute("PRAGMA user_version").fetchone()[0]
            if versao < 1 or con.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ErroCopia(422, NAO_E_COPIA)
        referencia = pasta / "referencia.db"
        ultima = migrar(referencia)
        if versao > ultima:
            raise ErroCopia(422, "Esta cópia é de uma versão mais nova do aplicativo. Atualize antes.")
        migrar(nova)
        with _abrir(nova) as con, _abrir(referencia) as certo:
            if (_estrutura(con) != _estrutura(certo)
                    or con.execute("PRAGMA foreign_key_check").fetchone()):
                raise ErroCopia(422, NAO_E_COPIA)
    except sqlite3.Error as erro:
        raise ErroCopia(422, NAO_E_COPIA) from erro
