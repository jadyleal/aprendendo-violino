"""Desligamento do servidor quando ele é aberto pela janela própria (app.janela)."""

import threading
import time
from collections.abc import Callable

#: Sem pedidos por este tempo, o celular é dado como parado.
OCIOSO_SEGUNDOS = 600


class Vida:
    def __init__(self, encerrar: Callable[[], None], relogio: Callable[[], float] = time.monotonic,
                 intervalo: float = 5) -> None:
        self._encerrar = encerrar
        self._relogio = relogio
        self._intervalo = intervalo
        self._ultimo_celular: float | None = None
        #: Identifica a espera em curso; trocar o valor cancela a anterior.
        self._espera: object | None = None
        self._trava = threading.Lock()

    def registrar_celular(self) -> None:
        self._ultimo_celular = self._relogio()

    @property
    def celular_em_uso(self) -> bool:
        u = self._ultimo_celular
        return u is not None and self._relogio() - u < OCIOSO_SEGUNDOS

    def manter(self) -> None:
        with self._trava:
            self._espera = None

    def encerrar(self) -> None:
        self._encerrar()

    def encerrar_quando_ocioso(self, ocupado: Callable[[], bool]) -> None:
        senha = object()
        with self._trava:
            self._espera = senha

        def esperar() -> None:
            while True:
                time.sleep(self._intervalo)
                livre = not self.celular_em_uso and not ocupado()
                with self._trava:
                    if self._espera is not senha:
                        return
                    if livre:
                        self._encerrar()
                        return

        threading.Thread(target=esperar, name="ociosidade", daemon=True).start()
