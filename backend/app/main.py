"""Aplicação FastAPI: API em /api e, se compilado, o frontend na raiz."""

import shutil
import sqlite3
import tempfile
from collections.abc import Callable, Iterator
from datetime import date
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Path as Caminho, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

from . import acesso, copia, importacoes, licoes, metodo, partituras, treinos
from .db import conectar, migrar
from .exemplo import criar_exemplo
from .reconhecimento import reconhecer
from .vida import Vida

RAIZ = Path(__file__).resolve().parents[2]
PASTA_DADOS = RAIZ / "dados"
PASTA_FRONTEND = RAIZ / "frontend" / "dist"


class PedidoPin(BaseModel):
    pin: str = Field(max_length=20)


class PedidoTom(BaseModel):
    quintas: int | None = Field(ge=-7, le=7)


class PedidoEncerrar(BaseModel):
    #: Só desligar quando o celular e a leitura de fotos terminarem.
    esperar: bool


class EstadoAplicativo(BaseModel):
    #: Falso se foi aberto por iniciar.cmd, que tem a própria janela.
    aplicativo: bool
    celular: bool
    lendo_foto: bool


class PedidoFavorita(BaseModel):
    favorita: bool


class EstadoAcesso(BaseModel):
    liberado: bool
    # Só preenchidos quando o pedido vem do próprio computador.
    endereco_celular: str | None = None
    pin: str | None = None
    #: O celular pode trocar http por https no mesmo endereço, para usar o microfone.
    seguro: bool = False


def criar_app(
    banco: Path = PASTA_DADOS / "violino.db",
    frontend: Path = PASTA_FRONTEND,
    ip_lan: str | None = None,
    porta: int = 8000,
    seguro: bool = False,
    reconhecedor: Callable[[bytes, Path], list[str]] = reconhecer,
    vida: Vida | None = None,
) -> FastAPI:
    migrar(banco)
    with conectar(banco) as con:
        acesso.obter_pin(con)
        criar_exemplo(con)

    # docs_url desligado: a página padrão carrega arquivos de um CDN externo.
    app = FastAPI(title="Aprendendo Violino", docs_url=None, redoc_url=None, openapi_url=None)
    limitador = acesso.LimitadorPin()
    imp = importacoes.Importacoes(banco, reconhecedor)
    livro = metodo.Livro(banco.parent)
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
        if vida and not acesso.eh_local(request.client.host if request.client else None):
            vida.registrar_celular()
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
                pin=acesso.obter_pin(con), seguro=seguro,
            )
        return EstadoAcesso(liberado=liberado(request, con), seguro=seguro)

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
        # Sem "secure": o acesso pela rede local também pode ser HTTP.
        resposta.set_cookie(
            acesso.COOKIE, acesso.criar_sessao(con), max_age=acesso.VALIDADE_SEGUNDOS,
            httponly=True, samesite="strict",
        )
        return EstadoAcesso(liberado=True, seguro=seguro)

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
        imp.apagar_da_partitura(con, score_id)
        partituras.apagar(con, score_id)

    @protegidas.put("/partituras/{score_id}/favorita", status_code=204)
    def favoritar_partitura(score_id: int, pedido: PedidoFavorita, con: Con) -> None:
        partituras.favoritar(con, score_id, pedido.favorita)

    @protegidas.put("/partituras/{score_id}/tom", status_code=204)
    def escolher_tom(score_id: int, pedido: PedidoTom, con: Con) -> None:
        partituras.escolher_tom(con, score_id, pedido.quintas)

    @protegidas.get("/partituras/{score_id}/retomada")
    def ver_retomada(score_id: int, con: Con) -> treinos.Retomada:
        return treinos.retomada(con, score_id)

    @protegidas.get("/sessoes")
    def ver_historico(con: Con) -> treinos.Historico:
        return treinos.historico(con)

    @protegidas.put("/sessoes/{sessao_id}", status_code=204)
    def gravar_sessao(
        sessao_id: Annotated[str, Caminho(pattern="^[0-9a-f]{32}$")],
        dados: treinos.DadosSessao, con: Con,
    ) -> None:
        treinos.gravar(con, sessao_id, dados)

    @protegidas.get("/licoes")
    def listar_licoes(con: Con) -> list[licoes.Licao]:
        return licoes.listar(con)

    @protegidas.post("/licoes/{topico}/respostas")
    def responder_licao(
        topico: licoes.Topico, resposta: licoes.Resposta, con: Con
    ) -> licoes.Licao:
        return licoes.responder(con, topico, resposta.certa)

    @protegidas.get("/importacoes")
    def listar_importacoes(con: Con) -> importacoes.ListaImportacoes:
        return imp.listar(con)

    @protegidas.post("/importacoes", status_code=201)
    def criar_importacao(con: Con) -> dict[str, int]:
        return {"id": imp.criar(con)}

    @protegidas.put("/importacoes/{job_id}/paginas/{idx}", status_code=204)
    async def enviar_pagina(job_id: int, idx: int, request: Request, nome: str = "") -> None:
        dados = bytearray()
        async for parte in request.stream():
            dados += parte
            if len(dados) > importacoes.MAX_BYTES:
                raise HTTPException(413, "O arquivo passa do limite de 40 MB.")

        def gravar() -> None:
            with conectar(banco) as con:
                imp.receber(con, job_id, idx, nome, bytes(dados))

        await run_in_threadpool(gravar)

    @protegidas.post("/importacoes/{job_id}/iniciar", status_code=202)
    def iniciar_importacao(job_id: int, con: Con) -> None:
        imp.iniciar(con, job_id)

    @protegidas.get("/importacoes/{job_id}")
    def ler_importacao(job_id: int, con: Con) -> importacoes.Importacao:
        return imp.ler(con, job_id)

    @protegidas.get("/importacoes/{job_id}/paginas/{idx}/imagem")
    def ver_imagem(job_id: int, idx: int, con: Con) -> FileResponse:
        return FileResponse(imp.imagem(con, job_id, idx), media_type="image/jpeg",
                            headers={"X-Content-Type-Options": "nosniff"})

    @protegidas.get("/importacoes/{job_id}/paginas/{idx}/linhas/{n}")
    def ver_linha(job_id: int, idx: int, n: int, con: Con) -> FileResponse:
        return FileResponse(imp.linha(con, job_id, idx, n), media_type="image/png",
                            headers={"X-Content-Type-Options": "nosniff"})

    @protegidas.post("/importacoes/{job_id}/partitura", status_code=201)
    def concluir_importacao(
        job_id: int, conteudo: partituras.Conteudo, con: Con
    ) -> partituras.Partitura:
        return imp.concluir(con, job_id, conteudo)

    @protegidas.delete("/importacoes/{job_id}", status_code=204)
    def apagar_importacao(job_id: int, con: Con) -> None:
        imp.apagar(con, job_id)

    def so_no_computador(request: Request) -> None:
        if not acesso.eh_local(request.client.host if request.client else None):
            raise HTTPException(403, "Faça isto no computador em que o aplicativo está instalado.")

    @protegidas.get("/metodo")
    def ver_metodo(con: Con) -> metodo.Metodo:
        return metodo.listar(con, livro)

    @protegidas.put("/metodo/livro", status_code=204, dependencies=[Depends(so_no_computador)])
    async def enviar_livro(request: Request) -> None:
        with metodo.receber_arquivo(livro) as f:
            enviado = Path(f.name)
            try:
                recebidos = 0
                async for parte in request.stream():
                    recebidos += len(parte)
                    if recebidos > metodo.MAX_BYTES:
                        raise HTTPException(413, "O arquivo passa do limite de 200 MB.")
                    await run_in_threadpool(f.write, parte)
                f.close()
                await run_in_threadpool(livro.guardar, enviado)
            finally:
                f.close()
                enviado.unlink(missing_ok=True)

    @protegidas.get("/metodo/paginas/{pagina}")
    def ver_pagina_do_livro(
        pagina: Annotated[int, Caminho(ge=1, le=metodo.PAGINAS_DO_LIVRO)], de: float = 0, ate: float = 1,
    ) -> Response:
        if not (0 <= de < ate <= 1 and ate - de >= 0.05):
            raise HTTPException(422, "Recorte inválido.")
        return Response(livro.ver(metodo.Recorte(pagina=pagina, de=de, ate=ate)), media_type="image/jpeg",
                        headers={"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"})

    @protegidas.put("/metodo/licoes/{licao}")
    def marcar_licao(licao: metodo.IdLicao, pedido: metodo.PedidoPronta, con: Con) -> metodo.Andamento:
        return metodo.marcar(con, licao, pedido.pronta)

    @protegidas.post("/metodo/licoes/{licao}/musica")
    def criar_musica_da_licao(
        licao: metodo.IdLicao, conteudo: partituras.Conteudo, con: Con
    ) -> metodo.Andamento:
        return metodo.criar_musica(con, licao, conteudo)

    @protegidas.post("/metodo/licoes/{licao}/importar", status_code=202)
    def importar_da_licao(
        licao: metodo.IdLicao, pedido: metodo.PedidoImportar, con: Con
    ) -> metodo.Andamento:
        return metodo.importar(con, licao, pedido, livro, imp)

    @protegidas.post("/partituras/{score_id}/resultado")
    def registrar_resultado(
        score_id: int, resultado: metodo.ResultadoGravado, con: Con
    ) -> metodo.Andamento | None:
        return metodo.registrar(con, score_id, resultado)

    def lendo_foto() -> bool:
        with conectar(banco) as con:
            return con.execute("SELECT 1 FROM import_job WHERE status IN ('na_fila', 'processando')"
                               ).fetchone() is not None

    @protegidas.get("/aplicativo", dependencies=[Depends(so_no_computador)])
    def ver_aplicativo() -> EstadoAplicativo:
        return EstadoAplicativo(aplicativo=vida is not None, lendo_foto=lendo_foto(),
                                celular=vida is not None and vida.celular_em_uso)

    @protegidas.post("/aplicativo/manter", status_code=204, dependencies=[Depends(so_no_computador)])
    def manter_aplicativo() -> None:
        if vida:
            vida.manter()

    @protegidas.post("/aplicativo/encerrar", status_code=204, dependencies=[Depends(so_no_computador)])
    def encerrar_aplicativo(pedido: PedidoEncerrar) -> None:
        if not vida:
            raise HTTPException(409, "Feche pela janela em que o aplicativo foi aberto.")
        if pedido.esperar:
            vida.encerrar_quando_ocioso(lendo_foto)
        else:
            vida.encerrar()

    @protegidas.get("/copia", dependencies=[Depends(so_no_computador)])
    def baixar_copia() -> FileResponse:
        pasta = Path(tempfile.mkdtemp(prefix="copia-"))
        try:
            copia.criar(banco, pasta / "copia.zip")
        except BaseException:
            shutil.rmtree(pasta, ignore_errors=True)
            raise
        return FileResponse(
            pasta / "copia.zip", media_type="application/zip",
            filename=f"aprendendo-violino-{date.today():%Y-%m-%d}.zip",
            background=BackgroundTask(shutil.rmtree, pasta, ignore_errors=True))

    @protegidas.post("/copia", dependencies=[Depends(so_no_computador)])
    async def restaurar_copia(request: Request) -> copia.Restaurada:
        with tempfile.TemporaryDirectory(prefix="copia-", ignore_cleanup_errors=True) as pasta:
            arquivo = Path(pasta) / "enviada.zip"
            recebidos = 0
            with arquivo.open("wb") as f:
                async for parte in request.stream():
                    recebidos += len(parte)
                    if recebidos > copia.MAX_BYTES:
                        raise HTTPException(413, "Esta cópia é grande demais.")
                    await run_in_threadpool(f.write, parte)
            return await run_in_threadpool(copia.restaurar, banco, arquivo)

    @app.exception_handler(importacoes.ErroImportacao)
    @app.exception_handler(copia.ErroCopia)
    @app.exception_handler(metodo.ErroMetodo)
    async def erro_explicado(
        request: Request, erro: importacoes.ErroImportacao | copia.ErroCopia | metodo.ErroMetodo
    ) -> JSONResponse:
        return JSONResponse({"detail": str(erro)}, erro.codigo)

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
