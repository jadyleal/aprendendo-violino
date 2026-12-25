"""Importações: recebimento dos arquivos, fila de reconhecimento e resultado."""

import io
import json
import logging
import queue
import shutil
import sqlite3
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from . import partituras
from .db import conectar
from .reconhecimento import (
    ErroReconhecimento, abrir_imagem, caminho_audiveris, extrair_musicxml, reconhecer,
)

MAX_PAGINAS = 20
MAX_BYTES = 40_000_000
MAX_LADO_VISUALIZACAO = 2200
#: Muda quando o leitor de fotos melhora: o que foi lido antes pode ser lido de novo.
VERSAO_LEITOR = 4

log = logging.getLogger("uvicorn.error")

Estado = Literal["recebendo", "na_fila", "processando", "pronta", "falhou", "concluida"]


class LinhaDaFoto(BaseModel):
    """Uma linha da partitura. Posições de 0 a 1."""
    #: Começo e fim da pauta no recorte.
    inicio: float = 0.05
    fim: float = 0.95
    alargada: bool = False
    #: Cantos na foto original: em sentido horário, a partir do superior esquerdo.
    quadro: list[tuple[float, float]] | None = None


class Pagina(BaseModel):
    nome: str
    tipo: Literal["imagem", "musicxml"]
    erro: str | None
    #: MusicXML de cada leitura; vazio enquanto não estiver pronta.
    leituras: list[str] = []
    #: Linhas da partitura que têm recorte para conferir de perto.
    linhas: list[LinhaDaFoto] = []
    #: A foto foi lida por uma versão anterior do leitor.
    desatualizada: bool = False


class ResumoImportacao(BaseModel):
    id: int
    estado: Estado
    erro: str | None
    partitura: int | None
    nomes: list[str]


class Importacao(BaseModel):
    id: int
    estado: Estado
    erro: str | None
    partitura: int | None
    paginas: list[Pagina]


class ListaImportacoes(BaseModel):
    reconhecimento_instalado: bool
    itens: list[ResumoImportacao]


class ErroImportacao(Exception):
    def __init__(self, codigo: int, mensagem: str) -> None:
        super().__init__(mensagem)
        self.codigo = codigo


NAO_ENCONTRADA = "Importação não encontrada."


class Importacoes:
    def __init__(self, banco: Path, reconhecedor: Callable[[bytes, Path], list[str]] = reconhecer):
        self._banco = banco
        self._raiz = banco.parent / "importacoes"
        self._reconhecer = reconhecedor
        self._fila: queue.Queue[int] = queue.Queue()
        with conectar(banco) as con:
            # Envios abandonados e trabalhos interrompidos por um desligamento.
            for (job_id,) in con.execute(
                "SELECT id FROM import_job WHERE status = 'recebendo'").fetchall():
                self._apagar(con, job_id)
            con.execute("UPDATE import_job SET status = 'na_fila' WHERE status = 'processando'")
            for (job_id,) in con.execute(
                "SELECT id FROM import_job WHERE status = 'na_fila' ORDER BY id"):
                self._fila.put(job_id)
        threading.Thread(target=self._trabalhar, name="reconhecimento", daemon=True).start()

    # --- Consulta ---

    def listar(self, con: sqlite3.Connection) -> ListaImportacoes:
        """Importações que ainda pedem atenção; as concluídas viraram partituras."""
        itens = [
            ResumoImportacao(
                id=j["id"], estado=j["status"], erro=j["error"], partitura=j["score_id"],
                nomes=[p["file_name"] for p in self._paginas(con, j["id"])],
            )
            for j in con.execute(
                """SELECT * FROM import_job WHERE status NOT IN ('concluida', 'recebendo')
                    ORDER BY id DESC""").fetchall()
        ]
        return ListaImportacoes(
            reconhecimento_instalado=caminho_audiveris() is not None, itens=itens)

    def ler(self, con: sqlite3.Connection, job_id: int) -> Importacao:
        j = self._job(con, job_id)
        prontas = j["status"] in ("pronta", "concluida")
        return Importacao(
            id=job_id, estado=j["status"], erro=j["error"], partitura=j["score_id"],
            paginas=[self._pagina(job_id, p, prontas) for p in self._paginas(con, job_id)],
        )

    def _pagina(self, job_id: int, p: sqlite3.Row, pronta: bool) -> Pagina:
        pagina = Pagina(nome=p["file_name"], tipo=p["kind"], erro=p["error"])
        if pronta:
            versao, pagina.leituras = self._leituras(job_id, p["idx"])
            pagina.linhas = self._linhas(job_id, p["idx"])
            pagina.desatualizada = (
                p["kind"] == "imagem" and bool(pagina.leituras) and versao < VERSAO_LEITOR)
        return pagina

    def imagem(self, con: sqlite3.Connection, job_id: int, idx: int) -> Path:
        self._job(con, job_id)
        caminho = self._pasta(job_id, idx) / "visualizacao.jpg"
        if not caminho.is_file():
            raise ErroImportacao(404, "Esta página não tem imagem.")
        return caminho

    def linha(self, con: sqlite3.Connection, job_id: int, idx: int, n: int) -> Path:
        self._job(con, job_id)
        caminho = self._pasta(job_id, idx) / f"linha_{n:02}.png"
        if not caminho.is_file():
            raise ErroImportacao(404, "Esta linha não tem recorte.")
        return caminho

    # --- Recebimento ---

    def criar(self, con: sqlite3.Connection) -> int:
        return con.execute("INSERT INTO import_job DEFAULT VALUES").lastrowid

    def receber(self, con: sqlite3.Connection, job_id: int, idx: int, nome: str, dados: bytes) -> None:
        if self._job(con, job_id)["status"] != "recebendo":
            raise ErroImportacao(409, "Esta importação já foi iniciada.")
        if not 0 <= idx < MAX_PAGINAS:
            raise ErroImportacao(422, f"O limite é de {MAX_PAGINAS} arquivos por importação.")
        try:
            xml = extrair_musicxml(dados)
            if xml is None and caminho_audiveris() is None and self._reconhecer is reconhecer:
                raise ErroImportacao(503, "O reconhecimento de fotos não está instalado. Execute "
                                          "instalar-reconhecimento.cmd na pasta do projeto.")
            visualizacao = None
            if xml is None:
                visualizacao = abrir_imagem(dados)
                visualizacao.thumbnail((MAX_LADO_VISUALIZACAO, MAX_LADO_VISUALIZACAO))
        except ErroReconhecimento as erro:
            raise ErroImportacao(422, str(erro)) from erro
        pasta = self._pasta(job_id, idx)
        pasta.mkdir(parents=True, exist_ok=True)
        # Nome interno fixo: o nome enviado só serve para exibição.
        (pasta / "original").write_bytes(dados)
        if xml is not None:
            self._gravar_leituras(job_id, idx, [xml])
        else:
            saida = io.BytesIO()
            visualizacao.save(saida, "JPEG", quality=88)
            (pasta / "visualizacao.jpg").write_bytes(saida.getvalue())
        con.execute(
            """INSERT INTO import_page (job_id, idx, file_name, kind) VALUES (?, ?, ?, ?)
               ON CONFLICT (job_id, idx) DO UPDATE
                  SET file_name = excluded.file_name, kind = excluded.kind""",
            (job_id, idx, nome.strip()[:200] or "sem nome", "imagem" if xml is None else "musicxml"),
        )

    def iniciar(self, con: sqlite3.Connection, job_id: int) -> None:
        # Uma importação pronta pode ser lida de novo quando o leitor melhora.
        if self._job(con, job_id)["status"] not in ("recebendo", "falhou", "pronta"):
            raise ErroImportacao(409, "Esta importação já foi iniciada.")
        paginas = self._paginas(con, job_id)
        if not paginas:
            raise ErroImportacao(422, "Envie pelo menos um arquivo.")
        if all(p["kind"] == "musicxml" for p in paginas):
            self._mudar(con, job_id, "pronta")
            return
        self._mudar(con, job_id, "na_fila")
        con.commit()  # O outro fio só pode ver o trabalho depois de gravado.
        self._fila.put(job_id)

    # --- Conclusão ---

    def concluir(
        self, con: sqlite3.Connection, job_id: int, conteudo: partituras.Conteudo
    ) -> partituras.Partitura:
        con.execute("BEGIN IMMEDIATE")
        if self._job(con, job_id)["status"] != "pronta":
            raise ErroImportacao(409, "Esta importação já foi salva ou ainda não terminou.")
        p = partituras.criar(con, conteudo, origem="importada")
        con.execute("UPDATE score SET original_file = ? WHERE id = ?",
                    (f"importacoes/{job_id}", p.id))
        self._mudar(con, job_id, "concluida")
        con.execute("UPDATE import_job SET score_id = ? WHERE id = ?", (p.id, job_id))
        return partituras.ler(con, p.id)

    def apagar(self, con: sqlite3.Connection, job_id: int) -> None:
        if self._job(con, job_id)["status"] == "concluida":
            raise ErroImportacao(409, "O original pertence a uma partitura salva.")
        self._apagar(con, job_id)

    def apagar_da_partitura(self, con: sqlite3.Connection, score_id: int) -> None:
        for (job_id,) in con.execute(
            "SELECT id FROM import_job WHERE score_id = ?", (score_id,)).fetchall():
            self._apagar(con, job_id)

    # --- Fila ---

    def _trabalhar(self) -> None:
        while True:
            job_id = self._fila.get()
            try:
                self._processar(job_id)
            except Exception:
                log.exception("Falha inesperada na importação %s", job_id)
                try:
                    with conectar(self._banco) as con:
                        self._mudar(con, job_id, "falhou", "Erro inesperado ao ler a imagem.")
                except sqlite3.Error:
                    log.exception("Não foi possível registrar a falha")

    def _processar(self, job_id: int) -> None:
        with conectar(self._banco) as con:
            if not con.execute(
                "UPDATE import_job SET status = 'processando' WHERE id = ? AND status = 'na_fila'",
                (job_id,)).rowcount:
                return  # Apagada enquanto esperava.
            paginas = self._paginas(con, job_id)
        erros: dict[int, str | None] = {}
        for p in paginas:
            if p["kind"] == "musicxml":
                erros[p["idx"]] = None
                continue
            pasta = self._pasta(job_id, p["idx"])
            try:
                leituras = self._reconhecer((pasta / "original").read_bytes(), pasta)
                self._gravar_leituras(job_id, p["idx"], leituras)
                erros[p["idx"]] = None
            except (ErroReconhecimento, FileNotFoundError) as erro:
                erros[p["idx"]] = (str(erro) if isinstance(erro, ErroReconhecimento)
                                   else "O arquivo original não está mais disponível.")
        with conectar(self._banco) as con:
            for idx, erro in erros.items():
                con.execute("UPDATE import_page SET error = ? WHERE job_id = ? AND idx = ?",
                            (erro, job_id, idx))
            falhas = [e for e in erros.values() if e]
            if len(falhas) == len(erros):
                self._mudar(con, job_id, "falhou", falhas[0])
            else:
                self._mudar(con, job_id, "pronta")

    # --- Interno ---

    def _pasta(self, job_id: int, idx: int) -> Path:
        return self._raiz / str(job_id) / f"pagina_{idx}"

    def _gravar_leituras(self, job_id: int, idx: int, leituras: list[str]) -> None:
        (self._pasta(job_id, idx) / "leituras.json").write_text(
            json.dumps({"versao": VERSAO_LEITOR, "leituras": leituras}, ensure_ascii=False),
            encoding="utf-8")

    def _leituras(self, job_id: int, idx: int) -> tuple[int, list[str]]:
        """Versão do leitor e o que ele leu. A primeira versão gravava só a lista."""
        arquivo = self._pasta(job_id, idx) / "leituras.json"
        if not arquivo.is_file():
            return VERSAO_LEITOR, []
        dados = json.loads(arquivo.read_text(encoding="utf-8"))
        return (1, dados) if isinstance(dados, list) else (dados["versao"], dados["leituras"])

    def _linhas(self, job_id: int, idx: int) -> list[LinhaDaFoto]:
        pasta = self._pasta(job_id, idx)
        arquivo = pasta / "linhas.json"
        if arquivo.is_file():
            return [LinhaDaFoto(**x) for x in json.loads(arquivo.read_text(encoding="utf-8"))]
        # A segunda versão do leitor guardava só os recortes.
        return [LinhaDaFoto() for _ in pasta.glob("linha_*.png")]

    @staticmethod
    def _job(con: sqlite3.Connection, job_id: int) -> sqlite3.Row:
        j = con.execute("SELECT * FROM import_job WHERE id = ?", (job_id,)).fetchone()
        if j is None:
            raise ErroImportacao(404, NAO_ENCONTRADA)
        return j

    @staticmethod
    def _paginas(con: sqlite3.Connection, job_id: int) -> list[sqlite3.Row]:
        return con.execute(
            "SELECT * FROM import_page WHERE job_id = ? ORDER BY idx", (job_id,)).fetchall()

    @staticmethod
    def _mudar(con: sqlite3.Connection, job_id: int, estado: Estado, erro: str | None = None) -> None:
        con.execute(
            """UPDATE import_job SET status = ?, error = ?,
                      updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?""",
            (estado, erro, job_id),
        )

    def _apagar(self, con: sqlite3.Connection, job_id: int) -> None:
        con.execute("DELETE FROM import_job WHERE id = ?", (job_id,))
        # Um reconhecimento em curso pode segurar arquivos; o resto sai agora.
        shutil.rmtree(self._raiz / str(job_id), ignore_errors=True)
