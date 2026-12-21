"""Aplicação FastAPI: API em /api e, se compilado, o frontend na raiz."""

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import acesso, partituras
from .db import conectar, migrar
from .exemplo import criar_exemplo

RAIZ = Path(__file__).resolve().parents[2]
PASTA_DADOS = RAIZ / "dados"
PASTA_FRONTEND = RAIZ / "frontend" / "dist"


class PedidoPin(BaseModel):
    pin: str = Field(max_length=20)


class EstadoAcesso(BaseModel):
    liberado: bool
    # Só preenchidos quando o pedido vem do próprio computador.
    endereco_celular: str | None = None
    pin: str | None = None


def criar_app(
    banco: Path = PASTA_DADOS / "violino.db",
    frontend: Path = PASTA_FRONTEND,
    ip_lan: str | None = None,
    porta: int = 8000,
) -> FastAPI:
    migrar(banco)
    with conectar(banco) as con:
        acesso.obter_pin(con)
        criar_exemplo(con)

    # docs_url desligado: a página padrão carrega arquivos de um CDN externo.
    app = FastAPI(title="Aprendendo Violino", docs_url=None, redoc_url=None, openapi_url=None)
    limitador = acesso.LimitadorPin()
    nomes = {"localhost", "127.0.0.1"} | ({ip_lan} if ip_lan else set())

    @app.middleware("http")
    async def conferir_origem(request: Request, call_next):
        """Barra outros sites que tentem usar o navegador para acessar a API."""
        if request.url.hostname not in nomes:
            return JSONResponse({"detail": "Endereço não permitido."}, status_code=400)
        origem = request.headers.get("origin")
        if (
            request.method not in ("GET", "HEAD", "OPTIONS")
            and origem is not None
            and urlsplit(origem).hostname not in nomes
        ):
            return JSONResponse({"detail": "Origem não permitida."}, status_code=403)
        return await call_next(request)

    def obter_con() -> Iterator[sqlite3.Connection]:
        with conectar(banco) as con:
            yield con

    Con = Annotated[sqlite3.Connection, Depends(obter_con, scope="function")]

    def liberado(request: Request, con: sqlite3.Connection) -> bool:
        ip = request.client.host if request.client else None
        return acesso.eh_local(ip) or acesso.sessao_valida(
            con, request.cookies.get(acesso.COOKIE)
        )

    def exigir_acesso(request: Request, con: Con) -> None:
        if not liberado(request, con):
            raise HTTPException(401, "Informe o PIN para acessar.")

    @app.get("/api/saude")
    def saude() -> dict[str, str]:
        return {"estado": "ok"}

    @app.get("/api/acesso")
    def ver_acesso(request: Request, con: Con) -> EstadoAcesso:
        if request.client and acesso.eh_local(request.client.host):
            return EstadoAcesso(
                liberado=True,
                endereco_celular=f"http://{ip_lan}:{porta}" if ip_lan else None,
                pin=acesso.obter_pin(con),
            )
        return EstadoAcesso(liberado=liberado(request, con))

    @app.post("/api/acesso")
    def informar_pin(pedido: PedidoPin, resposta: Response, con: Con) -> EstadoAcesso:
        certo, espera = limitador.tentar(pedido.pin.strip(), acesso.obter_pin(con))
        if espera:
            raise HTTPException(
                429, f"Muitas tentativas. Aguarde {espera} segundos.",
                headers={"Retry-After": str(espera)},
            )
        if not certo:
            raise HTTPException(401, "PIN incorreto.")
        # Sem "secure": o acesso pela rede local é HTTP.
        resposta.set_cookie(
            acesso.COOKIE, acesso.criar_sessao(con), max_age=acesso.VALIDADE_SEGUNDOS,
            httponly=True, samesite="strict",
        )
        return EstadoAcesso(liberado=True)

    protegidas = APIRouter(prefix="/api", dependencies=[Depends(exigir_acesso, scope="function")])

    @protegidas.get("/partituras")
    def listar_partituras(con: Con) -> list[partituras.ResumoPartitura]:
        return partituras.listar(con)

    @protegidas.post("/partituras", status_code=201)
    def criar_partitura(conteudo: partituras.Conteudo, con: Con) -> partituras.Partitura:
        return partituras.criar(con, conteudo)

    @protegidas.get("/partituras/{score_id}")
    def ler_partitura(score_id: int, con: Con) -> partituras.Partitura:
        return partituras.ler(con, score_id)

    @protegidas.put("/partituras/{score_id}")
    def alterar_partitura(
        score_id: int, alteracao: partituras.Alteracao, con: Con
    ) -> partituras.Partitura:
        return partituras.alterar(con, score_id, alteracao)

    @protegidas.delete("/partituras/{score_id}", status_code=204)
    def apagar_partitura(score_id: int, con: Con) -> None:
        partituras.apagar(con, score_id)

    @app.exception_handler(partituras.NaoEncontrada)
    async def nao_encontrada(request: Request, erro: Exception) -> JSONResponse:
        return JSONResponse({"detail": "Partitura não encontrada."}, 404)

    @app.exception_handler(partituras.ConflitoRevisao)
    async def conflito(request: Request, erro: Exception) -> JSONResponse:
        return JSONResponse(
            {"detail": "Esta partitura foi alterada em outro aparelho ou janela."}, 409)

    app.include_router(protegidas)

    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
    return app
