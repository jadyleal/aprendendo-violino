"""Inicia o servidor: python -m app"""

import argparse
import socket
import ssl
import sys
import threading
import webbrowser

import uvicorn

from . import acesso
from .certificado import contexto_seguro
from .db import conectar
from .main import PASTA_DADOS, PASTA_FRONTEND, criar_app
from .porta_dupla import PortaDupla
from .rede import descobrir_ip_lan
from .vida import Vida


def abrir_porta(ip: str, porta: int) -> socket.socket:
    familia = socket.AF_INET6 if ":" in ip else socket.AF_INET
    s = socket.socket(familia, socket.SOCK_STREAM)
    try:
        if sys.platform == "win32":
            # Impede que outro programa escute na mesma porta ao mesmo tempo.
            s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        s.bind((ip, porta))
    except OSError:
        s.close()
        raise
    return s


class Servidor(uvicorn.Server):
    """Abre o navegador só quando o servidor já responde. Na rede, atende também em https."""

    def __init__(self, config: uvicorn.Config, abrir: str | None,
                 rede: tuple[socket.socket, ssl.SSLContext] | None = None) -> None:
        super().__init__(config)
        self._abrir = abrir
        self._rede = rede
        self._dupla: PortaDupla | None = None

    def _protocolo(self):
        return self.config.http_protocol_class(
            config=self.config, server_state=self.server_state, app_state=self.lifespan.state)

    async def shutdown(self, sockets: list[socket.socket] | None = None) -> None:
        if self._dupla:
            self._dupla.fechar()
        await super().shutdown(sockets=sockets)

    async def startup(self, sockets: list[socket.socket] | None = None) -> None:
        await super().startup(sockets=sockets)
        if self.started and self._rede:
            self._dupla = PortaDupla(self._rede[0], self._protocolo, self._rede[1])
            self._dupla.abrir()
        if self.started and self._abrir:
            # Em outra thread: abrir o navegador pode demorar, e o servidor precisa responder.
            threading.Thread(target=webbrowser.open, args=(self._abrir,), daemon=True).start()


def main() -> int:
    parser = argparse.ArgumentParser(prog="app")
    parser.add_argument("--porta", type=int, default=8000)
    parser.add_argument("--somente-local", action="store_true",
                        help="não aceita conexões do celular")
    parser.add_argument("--abrir", action="store_true", help="abre a página no navegador")
    parser.add_argument("--aplicativo", action="store_true",
                        help="usado por app.janela, que desliga o servidor ao fechar")
    args = parser.parse_args()

    ip_lan = None if args.somente_local else descobrir_ip_lan()
    try:
        # Escuta só no computador e na rede local, nunca em 0.0.0.0 (evita VPNs).
        portas = [abrir_porta("127.0.0.1", args.porta)]
        porta_rede = abrir_porta(ip_lan, args.porta) if ip_lan else None
    except OSError as erro:
        print(f"Não foi possível usar a porta {args.porta}: {erro}\n"
              "A aplicação já está aberta? Tente outra com --porta 8001.", file=sys.stderr)
        return 1

    try:
        # "localhost" tenta IPv6 primeiro; sem isto há espera de cerca de 2 s.
        portas.append(abrir_porta("::1", args.porta))
    except OSError:
        pass  # IPv6 desligado: o endereço IPv4 continua funcionando.

    seguro = None
    if porta_rede:
        try:
            seguro = contexto_seguro(PASTA_DADOS / "certificado", ip_lan)
        except Exception as erro:
            # Sem ele o celular perde só o microfone; o resto precisa continuar.
            print(f"Endereço seguro indisponível: {erro!r}", file=sys.stderr)
            portas.append(porta_rede)

    banco = PASTA_DADOS / "violino.db"
    servidores: list[Servidor] = []

    def encerrar() -> None:
        for s in servidores:
            s.should_exit = True

    app = criar_app(banco, ip_lan=ip_lan, porta=args.porta, seguro=seguro is not None,
                    vida=Vida(encerrar) if args.aplicativo else None)
    with conectar(banco) as con:
        pin = acesso.obter_pin(con)

    print("\n  APRENDENDO VIOLINO")
    print(f"  Neste computador: http://localhost:{args.porta}")
    if ip_lan:
        print(f"  No celular:       http://{ip_lan}:{args.porta}   PIN: {pin}")
        if seguro:
            print(f"  Com microfone:    https://{ip_lan}:{args.porta}")
    elif not args.somente_local:
        print("  Rede local não encontrada: acesso apenas neste computador.")
    if not PASTA_FRONTEND.is_dir():
        print("  Aviso: a interface não foi compilada (use iniciar.cmd).")
    print("  Para encerrar: Ctrl+C\n", flush=True)

    # proxy_headers desligado: senão um cabeçalho poderia forjar o IP de origem.
    config = uvicorn.Config(app, log_level="warning", proxy_headers=False,
                            timeout_graceful_shutdown=5)
    endereco = f"http://localhost:{args.porta}"
    servidores.append(Servidor(config, endereco if args.abrir else None,
                               (porta_rede, seguro) if seguro else None))
    servidores[0].run(sockets=portas)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
