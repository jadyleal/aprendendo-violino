"""Tratamento da imagem e execução do Audiveris em processo separado.

Cada imagem é lida em três versões. Nenhum ajuste vence sempre (ver
experimentos/omr/RESULTADOS.md); quem compara as leituras é o motor musical.
"""

import atexit
import io
import os
import shutil
import subprocess
import sys
import threading
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

RAIZ = Path(__file__).resolve().parents[2]
FERRAMENTAS = RAIZ / "ferramentas"
TEMPO_LIMITE = 150
MAX_PIXELS_ENTRADA = 80_000_000
MAX_PIXELS_AUDIVERIS = 19_000_000
MAX_XML = 30_000_000
FORMATOS = ("JPEG", "PNG", "WEBP", "BMP", "TIFF", "GIF")
VARIANTES = ((20, True), (20, False), (24, True))  # (px entre linhas, nitidez)

_processos: set[subprocess.Popen] = set()
_trava = threading.Lock()


class ErroReconhecimento(Exception):
    """Mensagem pronta para mostrar ao usuário."""


def caminho_audiveris() -> Path | None:
    caminho = Path(os.environ.get("VIOLINO_AUDIVERIS")
                   or FERRAMENTAS / "audiveris" / "Audiveris" / "Audiveris.exe")
    return caminho if caminho.is_file() else None


# --- Entrada -----------------------------------------------------------------

def abrir_imagem(dados: bytes) -> Image.Image:
    """Confere pelo conteúdo, não pela extensão, e aplica a rotação da câmera."""
    try:
        img = Image.open(io.BytesIO(dados), formats=FORMATOS)
        if img.width * img.height > MAX_PIXELS_ENTRADA:
            raise ErroReconhecimento("A imagem é grande demais. O limite é de 80 megapixels.")
        rgba = ImageOps.exif_transpose(img).convert("RGBA")
    except ErroReconhecimento:
        raise
    except Exception as erro:
        raise ErroReconhecimento(
            "Não consegui abrir este arquivo como imagem. Use JPG, PNG ou WebP.") from erro
    # Transparência vira branco: o Audiveris a leria como preto.
    fundo = Image.new("RGBA", rgba.size, "white")
    fundo.alpha_composite(rgba)
    return fundo.convert("RGB")


def extrair_musicxml(dados: bytes) -> str | None:
    """Texto do MusicXML (puro ou .mxl); None se o arquivo for outra coisa."""
    if dados[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(dados)) as z:
                nomes = [i for i in z.infolist() if i.filename.lower().endswith((".xml", ".musicxml"))
                         and not i.filename.startswith("META-INF")]
                if not nomes:
                    raise ErroReconhecimento("O arquivo compactado não contém MusicXML.")
                with z.open(nomes[0]) as f:
                    dados = f.read(MAX_XML + 1)
        except (zipfile.BadZipFile, NotImplementedError, RuntimeError) as erro:
            raise ErroReconhecimento("O arquivo compactado está danificado.") from erro
        if len(dados) > MAX_XML:
            raise ErroReconhecimento("O MusicXML é grande demais.")
    if dados[:2] in (b"\xff\xfe", b"\xfe\xff"):
        texto = dados.decode("utf-16", errors="replace")
    else:
        texto = dados.decode("utf-8-sig", errors="replace")
    if not texto.lstrip().startswith("<"):
        return None
    if "<score-partwise" not in texto:
        raise ErroReconhecimento("Este XML não é uma partitura MusicXML do tipo aceito (score-partwise).")
    return texto


# --- Tratamento da imagem ----------------------------------------------------

def _achar_folha(img: np.ndarray) -> np.ndarray | None:
    """Cantos da folha, quando ela aparece sobre um fundo mais escuro."""
    escala = 800 / max(img.shape)
    mini = cv2.resize(img, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)
    mini = cv2.morphologyEx(mini, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    if mini.std() < 12:
        return None  # Fundo uniforme: já é só a folha.
    _, claro = cv2.threshold(mini, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    contornos, _ = cv2.findContours(claro, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contornos:
        return None
    maior = cv2.convexHull(max(contornos, key=cv2.contourArea))
    quad = cv2.approxPolyDP(maior, 0.03 * cv2.arcLength(maior, True), True)
    if len(quad) != 4 or cv2.contourArea(quad) < 0.3 * mini.size:
        return None
    p = quad.reshape(4, 2).astype(np.float32) / escala
    soma, dif = p.sum(1), p[:, 0] - p[:, 1]
    return np.float32([p[soma.argmin()], p[dif.argmax()], p[soma.argmax()], p[dif.argmin()]])


def _endireitar(img: np.ndarray, q: np.ndarray) -> np.ndarray:
    lado = lambda a, b: float(np.linalg.norm(q[a] - q[b]))
    larg, alt = int(max(lado(0, 1), lado(2, 3))), int(max(lado(0, 3), lado(1, 2)))
    m = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [larg, 0], [larg, alt], [0, alt]]))
    img = cv2.warpPerspective(img, m, (larg, alt), flags=cv2.INTER_CUBIC, borderValue=255)
    borda = max(4, larg // 150)
    img[:borda], img[-borda:], img[:, :borda], img[:, -borda:] = 255, 255, 255, 255
    return img


def _uniformizar(img: np.ndarray) -> np.ndarray:
    """Tira sombras dividindo pelo tom do papel. Não mexe em imagem já limpa."""
    k = max(15, min(img.shape) // 60) | 1
    fundo = cv2.dilate(img, np.ones((k, k), np.uint8))
    escala = 400 / max(img.shape)
    mini = cv2.medianBlur(cv2.resize(fundo, None, fx=escala, fy=escala,
                                     interpolation=cv2.INTER_AREA), 15)
    if np.percentile(mini, 5) > 235:
        return img
    fundo = cv2.resize(mini, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_LINEAR)
    return cv2.divide(img, fundo, scale=255)


def espaco_da_pauta(img: np.ndarray) -> float | None:
    """Distância entre as linhas da pauta, em pixels, com fração.

    Mede faixas verticais separadas e usa a mediana: assim uma leve inclinação
    não desmancha o padrão.
    """
    n, medidas = 8, []
    largura = img.shape[1]
    for x in range(12):
        faixa = img[:, largura * (x + 2) // 16: largura * (x + 3) // 16]
        perfil = (255 - faixa.astype(np.float32)).mean(1)
        perfil -= cv2.blur(perfil[:, None], (1, 41))[:, 0]
        fino = cv2.resize(perfil[:, None], (1, len(perfil) * n), interpolation=cv2.INTER_CUBIC)[:, 0]
        maximo = min(80, len(perfil) // 3)
        if maximo <= 5:
            return None
        ac = np.array([float((fino[:-k] * fino[k:]).mean()) for k in range(4 * n, maximo * n)])
        picos = [k for k in range(1, len(ac) - 1) if ac[k] > ac[k - 1] and ac[k] >= ac[k + 1]]
        if not picos or max(ac[k] for k in picos) <= 0:
            continue
        limite = 0.6 * max(ac[k] for k in picos)
        medidas.append(next(k for k in picos if ac[k] >= limite) / n + 4)
    return float(np.median(medidas)) if len(medidas) >= 4 else None


def preparar(imagem: Image.Image) -> list[np.ndarray]:
    """Devolve as versões da imagem que serão lidas."""
    img = np.array(imagem.convert("L"))
    folha = _achar_folha(img)
    if folha is not None:
        img = _endireitar(img, folha)
    img = _uniformizar(img)
    espaco = espaco_da_pauta(img)
    if espaco is None:
        raise ErroReconhecimento(MSG_SEM_PAUTA)
    versoes = []
    for alvo, nitidez in VARIANTES:
        fator = min(alvo / espaco, (MAX_PIXELS_AUDIVERIS / img.size) ** 0.5)
        interpolacao = (cv2.INTER_AREA if fator < 1 else
                        cv2.INTER_LANCZOS4 if nitidez else cv2.INTER_CUBIC)
        v = cv2.resize(img, None, fx=fator, fy=fator, interpolation=interpolacao)
        if nitidez:
            v = cv2.addWeighted(v, 1.8, cv2.GaussianBlur(v, (0, 0), alvo / 12), -0.8, 0)
        versoes.append(v)
    return versoes


# --- Audiveris ---------------------------------------------------------------

MSG_SEM_PAUTA = ("Não encontrei pautas nesta imagem. Tente uma foto mais próxima, reta, "
                 "bem iluminada e sem sombras.")


def _encerrar(p: subprocess.Popen) -> None:
    if p.poll() is not None:
        return
    if sys.platform == "win32":
        # O lançador cria um processo filho, que sobreviveria a p.kill().
        subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True)
    p.kill()


@atexit.register
def encerrar_todos() -> None:
    with _trava:
        pendentes = list(_processos)
    for p in pendentes:
        _encerrar(p)


def _executar(exe: Path, pasta: Path) -> str | None:
    """Lê pasta/entrada.png. Devolve o MusicXML ou None se nada foi reconhecido."""
    ambiente = {**os.environ, "TESSDATA_PREFIX": str(FERRAMENTAS / "tessdata")}
    with (pasta / "registro.txt").open("wb") as registro:
        p = subprocess.Popen(
            [str(exe), "-batch", "-transcribe", "-export", "-output", str(pasta),
             str(pasta / "entrada.png")],
            stdin=subprocess.DEVNULL, stdout=registro, stderr=subprocess.STDOUT, env=ambiente,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        with _trava:
            _processos.add(p)
        try:
            p.wait(TEMPO_LIMITE)
        except subprocess.TimeoutExpired:
            return None
        finally:
            _encerrar(p)
            with _trava:
                _processos.discard(p)
    # Uma imagem pode gerar mais de um arquivo (movimentos); vale o primeiro.
    saidas = sorted(pasta.glob("*.mxl"))
    return extrair_musicxml(saidas[0].read_bytes()) if saidas else None


def reconhecer(dados: bytes, pasta: Path) -> list[str]:
    """Faz as leituras da imagem, da mais à menos confiável em média."""
    exe = caminho_audiveris()
    if exe is None:
        raise ErroReconhecimento("O reconhecimento não está instalado neste computador.")
    versoes = preparar(abrir_imagem(dados))

    def ler(k: int) -> str | None:
        destino = pasta / f"leitura_{k}"
        destino.mkdir(parents=True, exist_ok=True)
        for antigo in destino.iterdir():
            antigo.unlink()
        cv2.imencode(".png", versoes[k])[1].tofile(destino / "entrada.png")
        texto = _executar(exe, destino)
        if texto:  # Sem resultado, o registro ajuda a entender a falha.
            shutil.rmtree(destino, ignore_errors=True)
        return texto

    simultaneos = max(1, min(len(versoes), (os.cpu_count() or 2) // 2))
    with ThreadPoolExecutor(simultaneos) as grupo:
        leituras = [x for x in grupo.map(ler, range(len(versoes))) if x and "<note" in x]
    if not leituras:
        raise ErroReconhecimento(
            "Não consegui ler notas nesta imagem. Tente uma foto mais próxima, reta e nítida.")
    return leituras
