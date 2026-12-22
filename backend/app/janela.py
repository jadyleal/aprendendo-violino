"""Abre o aplicativo em janela própria, sem console: pythonw -m app.janela

Prepara o que mudou, liga o servidor escondido, abre a janela e o desliga quando ela fecha.
"""

import argparse
import ctypes
import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import winreg
from collections.abc import Callable
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
NOME = "Aprendendo Violino"
SEM_CONSOLE = subprocess.CREATE_NO_WINDOW
ERRO, PERGUNTA = 0x10, 0x24  # Ícone de erro com OK; ícone de pergunta com Sim e Não.
NA_FRENTE = 0x40000
RESPOSTA_SIM = 6
JA_EXISTE = 183


class Falha(Exception):
    """Mensagem pronta para mostrar ao usuário."""


def mensagem(texto: str, tipo: int) -> int:
    return ctypes.windll.user32.MessageBoxW(None, texto, NOME, tipo | NA_FRENTE)


def achar_navegador() -> str:
    """Chrome ou Edge: só eles abrem uma página como janela de aplicativo."""
    for nome in ("chrome.exe", "msedge.exe"):
        for raiz in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            try:
                caminho = winreg.QueryValue(
                    raiz, rf"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{nome}").strip('"')
            except OSError:
                continue
            if Path(caminho).is_file():
                return caminho
    raise Falha("Não encontrei o Chrome nem o Edge neste computador. Instale um deles e abra de novo.")


class Servidor:
    def __init__(self, porta: int, somente_local: bool) -> None:
        self.porta = porta
        self.somente_local = somente_local
        self.endereco = f"http://localhost:{porta}"
        self.registro = RAIZ / "dados" / "aplicativo.log"

    def pedir(self, caminho: str, corpo: dict | None = None) -> dict | None:
        pedido = urllib.request.Request(
            f"http://127.0.0.1:{self.porta}/api{caminho}", method="GET" if corpo is None else "POST",
            data=None if corpo is None else json.dumps(corpo).encode(),
            headers={"Content-Type": "application/json"})
        # Sem proxy: o endereço é sempre deste computador.
        abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
        with abrir(pedido, timeout=5) as r:
            return json.loads(r.read() or b"null")

    def responde(self) -> bool:
        try:
            # Com a porta fechada, o Windows insistiria por uns 2 s antes de desistir.
            socket.create_connection(("127.0.0.1", self.porta), timeout=0.25).close()
            return self.pedir("/saude") == {"estado": "ok"}
        except (OSError, ValueError):
            return False

    def ligar(self) -> None:
        self.registro.parent.mkdir(exist_ok=True)
        argumentos = [str(Path(sys.executable).with_name("python.exe")), "-m", "app",
                      "--aplicativo", "--porta", str(self.porta)]
        if self.somente_local:
            argumentos.append("--somente-local")
        with self.registro.open("w", encoding="utf-8") as saida:
            processo = subprocess.Popen(
                argumentos, cwd=RAIZ / "backend", stdin=subprocess.DEVNULL, stdout=saida,
                stderr=subprocess.STDOUT, creationflags=SEM_CONSOLE,
                env={**os.environ, "PYTHONIOENCODING": "utf-8"})
        limite = time.monotonic() + 60
        while not self.responde():
            if processo.poll() is not None or time.monotonic() > limite:
                fim = self.registro.read_text(encoding="utf-8", errors="replace").strip()[-600:]
                raise Falha(f"O aplicativo não conseguiu ligar.\n\n{fim}")
            time.sleep(0.15)


def preparar(avisar: Callable[[str], None]) -> None:
    """Instala e compila só o que mudou, com o mesmo roteiro do iniciar.cmd."""
    linhas: list[str] = []
    with subprocess.Popen(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
         str(RAIZ / "iniciar.ps1"), "-SoPreparar"],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, encoding="utf-8", errors="replace", creationflags=SEM_CONSOLE,
    ) as p:
        for linha in p.stdout:
            linhas.append(linha.rstrip())
            if linha.rstrip().endswith("..."):
                avisar("Preparando uma atualização. Pode levar alguns minutos…")
    if p.returncode:
        raise Falha("Não consegui preparar o aplicativo.\n\n" + "\n".join(linhas)[-600:])


class Janela:
    def __init__(self, navegador: str, endereco: str, perfil: Path) -> None:
        self.perfil = perfil
        self.comando = [
            navegador, f"--app={endereco}", f"--user-data-dir={perfil}", "--no-first-run",
            "--no-default-browser-check", "--disable-background-mode"]

    def abrir(self) -> subprocess.Popen:
        return subprocess.Popen(self.comando)

    def em_uso(self) -> bool:
        """O navegador segura este arquivo enquanto houver janela deste perfil."""
        try:
            with (self.perfil / "lockfile").open("r+b"):
                return False
        except FileNotFoundError:
            return False
        except OSError:
            return True

    def esperar_fechar(self, processo: subprocess.Popen) -> None:
        processo.wait()
        # Se já havia uma janela aberta, o processo novo só repassa o pedido e sai.
        time.sleep(1)
        while self.em_uso():
            time.sleep(1)


def desligar(servidor: Servidor) -> None:
    try:
        estado = servidor.pedir("/aplicativo")
        # Aberto por iniciar.cmd: quem fecha é aquela janela.
        if not estado["aplicativo"]:
            return
        esperar = False
        if estado["celular"] or estado["lendo_foto"]:
            motivo = ("O celular usou o aplicativo há pouco." if estado["celular"]
                      else "Uma foto ainda está sendo lida.")
            esperar = mensagem(
                f"{motivo}\n\nDesligar mesmo assim?\n\nSe escolher Não, ele continua ligado e se "
                "desliga sozinho quando ninguém mais estiver usando.", PERGUNTA) != RESPOSTA_SIM
        servidor.pedir("/aplicativo/encerrar", {"esperar": esperar})
    except (OSError, ValueError, KeyError, TypeError):
        pass  # Já desligado.


def abrir_tudo(servidor: Servidor, avisar: Callable[[str], None]) -> tuple[Janela, subprocess.Popen]:
    navegador = achar_navegador()
    ligado = False
    if servidor.responde():
        try:
            servidor.pedir("/aplicativo/manter", {})
            ligado = True
        except urllib.error.HTTPError as erro:
            raise Falha("Uma versão antiga do aplicativo está aberta em outra janela. "
                        "Feche-a e abra de novo.") from erro
        except OSError:
            time.sleep(2)  # Estava desligando.
    if not ligado:
        preparar(avisar)
        avisar("Abrindo…")
        servidor.ligar()
    janela = Janela(navegador, servidor.endereco, RAIZ / "dados" / "janela")
    return janela, janela.abrir()


def com_abertura(tarefa: Callable[[Callable[[str], None]], object]) -> object:
    """Executa a tarefa mostrando uma pequena tela de abertura."""
    import tkinter as tk

    recados: queue.Queue[tuple[str, object]] = queue.Queue()

    def trabalhar() -> None:
        try:
            recados.put(("fim", tarefa(lambda texto: recados.put(("texto", texto)))))
        except Exception as erro:
            recados.put(("erro", erro))

    tela = tk.Tk()
    tela.overrideredirect(True)
    tela.configure(bg="#090b16", highlightbackground="#4aa8ff", highlightthickness=1)
    largura, altura = 420, 150
    tela.geometry(f"{largura}x{altura}+{(tela.winfo_screenwidth() - largura) // 2}"
                  f"+{(tela.winfo_screenheight() - altura) // 2}")
    tk.Label(tela, text=NOME, bg="#090b16", fg="#eef0ff", font=("Segoe UI", 18, "bold")).pack(pady=(34, 6))
    texto = tk.Label(tela, text="Abrindo…", bg="#090b16", fg="#aab1d6", font=("Segoe UI", 10))
    texto.pack()
    resultado: list[tuple[str, object]] = []

    def conferir() -> None:
        while not recados.empty():
            tipo, valor = recados.get()
            if tipo == "texto":
                texto.configure(text=valor)
            else:
                resultado.append((tipo, valor))
                tela.destroy()
                return
        tela.after(50, conferir)

    threading.Thread(target=trabalhar, daemon=True).start()
    conferir()
    tela.mainloop()
    tipo, valor = resultado[0]
    if tipo == "erro":
        raise valor
    return valor


def main() -> int:
    parser = argparse.ArgumentParser(prog="app.janela")
    parser.add_argument("--porta", type=int, default=8000)
    parser.add_argument("--somente-local", action="store_true")
    args = parser.parse_args()
    servidor = Servidor(args.porta, args.somente_local)
    # Um iniciador por porta: o segundo clique só abre outra janela, e o primeiro cuida de desligar.
    trava = ctypes.windll.kernel32
    trava.SetLastError(0)
    trava.CreateMutexW(None, False, f"Local\\AprendendoViolino-{args.porta}")
    segundo = trava.GetLastError() == JA_EXISTE
    try:
        if segundo:
            if servidor.responde():
                Janela(achar_navegador(), servidor.endereco, RAIZ / "dados" / "janela").abrir()
            return 0
        janela, processo = com_abertura(lambda avisar: abrir_tudo(servidor, avisar))
        janela.esperar_fechar(processo)
        desligar(servidor)
        return 0
    except Falha as erro:
        mensagem(str(erro), ERRO)
    except Exception as erro:
        mensagem(f"Erro inesperado: {erro!r}", ERRO)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
