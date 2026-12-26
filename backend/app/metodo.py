"""Trilha do método: o livro em PDF da própria pessoa e o andamento das lições.

O PDF fica só em `dados/metodo/`, neste computador. As páginas são desenhadas a cada pedido.
"""

import io
import os
import sqlite3
import tempfile
import threading
from pathlib import Path
from typing import Annotated, Literal, Self

import numpy as np
import pypdfium2 as pdfium
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from . import partituras
from .importacoes import Importacoes

MAX_BYTES = 200_000_000
#: As lições apontam para páginas desta digitalização (volumes 1 a 10 em um arquivo só).
PAGINAS_DO_LIVRO = 285
LARGURA_TELA = 1400
#: Uns 300 pontos por polegada em uma folha A4, o tamanho em que o leitor erra menos.
ALTURA_LEITURA = 3400
#: Recorte menor que esta parte da página não é lido sozinho.
PEDACO = 0.25

#: Metas de uma gravação da música inteira: (percentual de certas, velocidade).
METAS = ((80, 75), (80, 100), (95, 100))
#: Parte das notas que precisa ter sido julgada: um trecho não vale pela música.
COBERTURA = 0.9

IdLicao = Annotated[str, StringConstraints(pattern=r"^v(10|[1-9])-[a-z0-9-]{1,40}$")]


class ErroMetodo(Exception):
    def __init__(self, codigo: int, mensagem: str) -> None:
        super().__init__(mensagem)
        self.codigo = codigo


class Recorte(BaseModel):
    """Parte de uma página, contada de 1. `de` e `ate` vão de 0 (topo) a 1."""
    model_config = ConfigDict(extra="forbid")
    pagina: int = Field(ge=1, le=PAGINAS_DO_LIVRO)
    de: float = Field(default=0, ge=0, le=1)
    ate: float = Field(default=1, ge=0, le=1)

    @model_validator(mode="after")
    def _em_ordem(self) -> Self:
        if self.ate - self.de < 0.05:
            raise ValueError("o recorte é pequeno demais")
        return self


class PedidoImportar(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nome: str = Field(min_length=1, max_length=120)
    paginas: list[Recorte] = Field(min_length=1, max_length=20)


class PedidoPronta(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pronta: bool


class ResultadoGravado(BaseModel):
    model_config = ConfigDict(extra="forbid")
    certas: int = Field(ge=0)
    julgadas: int = Field(ge=0)
    #: Notas da música inteira.
    total: int = Field(ge=1)
    velocidade: int = Field(ge=25, le=150)

    @model_validator(mode="after")
    def _coerente(self) -> Self:
        if not self.certas <= self.julgadas <= self.total:
            raise ValueError("as contas não fecham")
        return self


class Andamento(BaseModel):
    id: str
    pronta: Literal["medida", "marcada"] | None
    estrelas: int
    percentual: int | None
    velocidade: int | None
    partitura: int | None
    #: Leitura do livro que ainda não virou música.
    importacao: int | None
    segundos_treinados: int
    ultimo_treino: str | None


class Metodo(BaseModel):
    livro: bool
    licoes: list[Andamento]


# --- Livro ---

#: O PDFium não aceita dois usos ao mesmo tempo.
_pdfium = threading.Lock()


def _abrir(caminho: Path) -> pdfium.PdfDocument:
    try:
        return pdfium.PdfDocument(caminho)
    except (pdfium.PdfiumError, FileNotFoundError) as erro:
        raise ErroMetodo(422, "Não consegui abrir este arquivo como PDF.") from erro


def _sem_faixas(im: Image.Image) -> Image.Image:
    """Tira as faixas pretas que algumas digitalizações têm dos lados."""
    clara = np.asarray(im.convert("L")).mean(axis=0) > 90
    if not clara.any():
        return im
    inicio, fim = int(clara.argmax()), len(clara) - int(clara[::-1].argmax())
    return im.crop((inicio, 0, fim, im.height)) if fim - inicio > im.width * 0.3 else im


class Livro:
    def __init__(self, pasta_dados: Path) -> None:
        self._arquivo = pasta_dados / "metodo" / "livro.pdf"

    @property
    def existe(self) -> bool:
        return self._arquivo.is_file()

    def guardar(self, enviado: Path) -> None:
        with _pdfium:
            doc = _abrir(enviado)
            paginas = len(doc)
            doc.close()
        if paginas != PAGINAS_DO_LIVRO:
            raise ErroMetodo(422, f"As lições foram ligadas a um PDF de {PAGINAS_DO_LIVRO} páginas, com os "
                                  f"volumes 1 a 10. Este tem {paginas}, e as páginas não coincidiriam.")
        self._arquivo.parent.mkdir(parents=True, exist_ok=True)
        with _pdfium:  # Nenhuma página sendo desenhada enquanto o arquivo muda.
            os.replace(enviado, self._arquivo)

    def pasta_de_envio(self) -> Path:
        self._arquivo.parent.mkdir(parents=True, exist_ok=True)
        return self._arquivo.parent

    def _desenhar(self, r: Recorte, *, largura: int | None = None, altura: int | None = None) -> Image.Image:
        if not self.existe:
            raise ErroMetodo(404, "O livro ainda não foi adicionado.")
        with _pdfium:
            doc = _abrir(self._arquivo)
            try:
                pagina = doc[r.pagina - 1]
                w, h = pagina.get_size()
                im = pagina.render(scale=largura / w if largura else altura / h).to_pil().convert("RGB")
            finally:
                doc.close()
        im = im.crop((0, round(im.height * r.de), im.width, round(im.height * r.ate)))
        return _sem_faixas(im)

    def ver(self, r: Recorte) -> bytes:
        saida = io.BytesIO()
        self._desenhar(r, largura=LARGURA_TELA).save(saida, "JPEG", quality=85)
        return saida.getvalue()

    def para_leitura(self, recortes: list[Recorte]) -> list[bytes]:
        """Uma folha por página. Um pedaço pequeno vai colado no topo da seguinte: sozinho, com uma
        pauta só, o leitor erra até a clave."""
        folhas: list[bytes] = []
        soltos: list[Image.Image] = []
        for k, r in enumerate(recortes):
            soltos.append(self._desenhar(r, altura=ALTURA_LEITURA).convert("L"))
            if r.ate - r.de < PEDACO and k < len(recortes) - 1:
                continue
            folha = Image.new("L", (max(i.width for i in soltos), sum(i.height for i in soltos)), 255)
            y = 0
            for i in soltos:
                folha.paste(i, (0, y))
                y += i.height
            saida = io.BytesIO()
            folha.save(saida, "PNG")
            folhas.append(saida.getvalue())
            soltos = []
        return folhas


# --- Lições ---

_CONSULTA = """
SELECT l.*, coalesce(l.score_id, j.score_id) AS musica, j.status AS leitura,
       (SELECT coalesce(sum(active_seconds), 0) FROM practice_session p
         WHERE p.score_id = coalesce(l.score_id, j.score_id)) AS segundos,
       (SELECT max(updated_at) FROM practice_session p
         WHERE p.score_id = coalesce(l.score_id, j.score_id)) AS ultimo
  FROM method_lesson l LEFT JOIN import_job j ON j.id = l.import_id
"""


def _andamento(r: sqlite3.Row) -> Andamento:
    return Andamento(
        id=r["id"], pronta=r["done_how"], estrelas=r["stars"], percentual=r["best_percent"],
        velocidade=r["best_speed"], partitura=r["musica"],
        importacao=r["import_id"] if r["musica"] is None else None,
        segundos_treinados=r["segundos"], ultimo_treino=r["ultimo"],
    )


def _ler(con: sqlite3.Connection, licao: str) -> Andamento:
    return _andamento(con.execute(f"{_CONSULTA} WHERE l.id = ?", (licao,)).fetchone())


def _garantir(con: sqlite3.Connection, licao: str) -> Andamento:
    """A linha da lição, já com o banco reservado: dois toques não criam duas músicas."""
    con.execute("BEGIN IMMEDIATE")
    con.execute("INSERT INTO method_lesson (id) VALUES (?) ON CONFLICT DO NOTHING", (licao,))
    return _ler(con, licao)


def listar(con: sqlite3.Connection, livro: Livro) -> Metodo:
    """Só as lições em que já se mexeu."""
    return Metodo(livro=livro.existe, licoes=[_andamento(r) for r in con.execute(f"{_CONSULTA} ORDER BY l.id")])


def marcar(con: sqlite3.Connection, licao: str, pronta: bool) -> Andamento:
    atual = _garantir(con, licao)
    if pronta and atual.pronta is None:
        con.execute("""UPDATE method_lesson SET done_how = 'marcada',
                              done_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?""", (licao,))
    elif not pronta:
        # O que o microfone mediu continua valendo; só a palavra da pessoa é retirada.
        con.execute("UPDATE method_lesson SET done_how = NULL, done_at = NULL WHERE id = ? AND done_how = 'marcada'",
                    (licao,))
    return _ler(con, licao)


def criar_musica(con: sqlite3.Connection, licao: str, conteudo: partituras.Conteudo) -> Andamento:
    """Põe a música da lição na biblioteca, uma vez só."""
    if _garantir(con, licao).partitura is None:
        p = partituras.criar(con, conteudo)
        con.execute("UPDATE method_lesson SET score_id = ?, import_id = NULL WHERE id = ?", (p.id, licao))
    return _ler(con, licao)


def importar(con: sqlite3.Connection, licao: str, pedido: PedidoImportar, livro: Livro, imp: Importacoes) -> Andamento:
    """Manda as páginas da lição para o leitor de fotos. O resultado ainda precisa ser conferido."""
    # Desenhar demora: antes de reservar o banco.
    folhas = livro.para_leitura(pedido.paginas)
    atual = _garantir(con, licao)
    if atual.partitura is not None or atual.importacao is not None:
        return atual
    job = imp.criar(con)
    for k, folha in enumerate(folhas):
        # O nome da primeira vira o título, se o leitor não o achar na folha.
        nome = f"{pedido.nome}, folha {k + 1}" if k else pedido.nome
        imp.receber(con, job, k, f"{nome}.png", folha)
    con.execute("UPDATE method_lesson SET import_id = ? WHERE id = ?", (job, licao))
    imp.iniciar(con, job)
    return _ler(con, licao)


def registrar(con: sqlite3.Connection, score_id: int, r: ResultadoGravado) -> Andamento | None:
    """Guarda a melhor gravação da lição a que a música pertence; nulo se ela não é de nenhuma."""
    con.execute("BEGIN IMMEDIATE")
    linha = con.execute(f"{_CONSULTA} WHERE coalesce(l.score_id, j.score_id) = ?", (score_id,)).fetchone()
    if linha is None:
        return None
    # Em outro tom, os dedos são outros: não é a peça da lição.
    transposta = con.execute("SELECT play_fifths FROM score WHERE id = ?", (score_id,)).fetchone()[0] is not None
    if transposta or r.julgadas < COBERTURA * r.total:
        return _andamento(linha)
    percentual = 100 * r.certas // r.julgadas
    estrelas = sum(percentual >= p and r.velocidade >= v for p, v in METAS)
    melhor = (linha["stars"], linha["best_percent"] or 0, linha["best_speed"] or 0)
    if (estrelas, percentual, r.velocidade) > melhor:
        con.execute("UPDATE method_lesson SET stars = ?, best_percent = ?, best_speed = ? WHERE id = ?",
                    (estrelas, percentual, r.velocidade, linha["id"]))
    if estrelas:
        con.execute("""UPDATE method_lesson SET done_how = 'medida',
                              done_at = coalesce(done_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')) WHERE id = ?""",
                    (linha["id"],))
    return _ler(con, linha["id"])


def receber_arquivo(livro: Livro) -> "tempfile._TemporaryFileWrapper[bytes]":
    return tempfile.NamedTemporaryFile(dir=livro.pasta_de_envio(), suffix=".enviando", delete=False)
