"""Atende http e https na mesma porta: o primeiro byte diz qual é.

Assim o endereço antigo do celular continua valendo e o firewall não precisa de outra porta.
"""

import asyncio
import socket
import ssl
from collections.abc import Callable

#: Todo https começa por este byte; um pedido http começa por uma letra.
INICIO_TLS = 0x16
#: O navegador abre conexões de reserva e as deixa caladas por um tempo.
ESPERA_SEGUNDOS = 60
MAX_CALADAS = 200


async def _primeiro_byte(con: socket.socket) -> int | None:
    """Espia sem consumir. Nulo se o outro lado desistiu."""
    pausa = 0.002
    while True:
        try:
            dados = con.recv(1, socket.MSG_PEEK)
            return dados[0] if dados else None
        except BlockingIOError:
            await asyncio.sleep(pausa)
            pausa = min(0.05, pausa * 1.5)


class PortaDupla:
    def __init__(self, porta: socket.socket, protocolo: Callable[[], asyncio.Protocol],
                 contexto: ssl.SSLContext) -> None:
        self._porta = porta
        self._protocolo = protocolo
        self._contexto = contexto
        self._conexoes: set[asyncio.Task[None]] = set()
        self._tarefa: asyncio.Task[None] | None = None

    def abrir(self) -> None:
        self._porta.listen(100)
        self._porta.setblocking(False)
        self._tarefa = asyncio.create_task(self._aceitar())

    def fechar(self) -> None:
        for t in (self._tarefa, *self._conexoes):
            if t:
                t.cancel()
        self._porta.close()

    async def _aceitar(self) -> None:
        loop = asyncio.get_running_loop()
        while True:
            try:
                con, _ = await loop.sock_accept(self._porta)
            except OSError:
                # Quem ligou desistiu antes de ser atendido; a porta continua boa.
                if self._porta.fileno() < 0:
                    return
                await asyncio.sleep(0.05)
                continue
            if len(self._conexoes) >= MAX_CALADAS:
                con.close()
                continue
            t = asyncio.create_task(self._atender(con))
            self._conexoes.add(t)
            t.add_done_callback(self._conexoes.discard)

    async def _atender(self, con: socket.socket) -> None:
        entregue = False
        try:
            con.setblocking(False)
            async with asyncio.timeout(ESPERA_SEGUNDOS):
                byte = await _primeiro_byte(con)
            if byte is None:
                return
            entregue = True  # Daqui em diante, quem fecha é o asyncio.
            await asyncio.get_running_loop().connect_accepted_socket(
                self._protocolo, con, ssl=self._contexto if byte == INICIO_TLS else None)
        except (OSError, ssl.SSLError, TimeoutError):
            pass  # Conexão perdida ou recusada pelo celular, por exemplo no aviso de segurança.
        finally:
            if not entregue:
                con.close()
