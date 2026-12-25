"""Tratamento da imagem e execução do Audiveris em processo separado.

Cada imagem é lida em quatro versões, e cada linha da pauta, separada das outras: assim
um engano numa linha (fórmula de compasso, nome do instrumento) não estraga as demais.
Nenhum ajuste vence sempre (ver experimentos/omr/RESULTADOS.md); quem compara as
leituras é o motor musical.
"""

import atexit
import io
import json
import os
import shutil
import subprocess
import sys
import threading
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple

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
# Px entre linhas, força e raio da nitidez, preto e branco. Sem cinza, barras de colcheia
# coladas nas linhas da pauta saem melhor; com cinza, as linhas claras de imagens pequenas.
VARIANTES = ((20, 0.8, 1 / 12, False), (20, 1.6, 1 / 8, True), (24, 1.6, 1 / 8, True),
             (24, 1.6, 1 / 8, False))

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


def _endireitar(img: np.ndarray, q: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A folha vista de frente e a matriz que leva os pontos dela de volta à foto."""
    lado = lambda a, b: float(np.linalg.norm(q[a] - q[b]))
    larg, alt = int(max(lado(0, 1), lado(2, 3))), int(max(lado(0, 3), lado(1, 2)))
    m = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [larg, 0], [larg, alt], [0, alt]]))
    img = cv2.warpPerspective(img, m, (larg, alt), flags=cv2.INTER_CUBIC, borderValue=255)
    borda = max(4, larg // 150)
    img[:borda], img[-borda:], img[:, :borda], img[:, -borda:] = 255, 255, 255, 255
    return img, np.linalg.inv(m)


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


def preparar(imagem: Image.Image) -> tuple[list[np.ndarray], np.ndarray]:
    """As versões da imagem que serão lidas, e a matriz da primeira para a foto original.

    Na foto, as posições vão de 0 a 1 em cada direção.
    """
    img = np.array(imagem.convert("L"))
    para_original = np.diag([1 / img.shape[1], 1 / img.shape[0], 1.0])
    folha = _achar_folha(img)
    if folha is not None:
        img, volta = _endireitar(img, folha)
        para_original = para_original @ volta
    img = _uniformizar(img)
    espaco = espaco_da_pauta(img)
    if espaco is None:
        raise ErroReconhecimento(MSG_SEM_PAUTA)
    versoes = []
    for alvo, forca, raio, _ in VARIANTES:
        fator = min(alvo / espaco, (MAX_PIXELS_AUDIVERIS / img.size) ** 0.5)
        v = cv2.resize(img, None, fx=fator, fy=fator,
                       interpolation=cv2.INTER_AREA if fator < 1 else cv2.INTER_LANCZOS4)
        v = cv2.addWeighted(v, 1 + forca, cv2.GaussianBlur(v, (0, 0), alvo * raio), -forca, 0)
        versoes.append(v)
    escala = np.diag([img.shape[1] / versoes[0].shape[1], img.shape[0] / versoes[0].shape[0], 1.0])
    return versoes, para_original @ escala


def _preto_e_branco(img: np.ndarray, espaco: int) -> np.ndarray:
    """Compara cada ponto com a vizinhança: sombras e papel escuro não viram tinta."""
    return cv2.adaptiveThreshold(img, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY,
                                 3 * espaco | 1, 35)


# --- Linhas da pauta ----------------------------------------------------------

def _tracos(img: np.ndarray, espaco: int, comprimento: int) -> np.ndarray:
    """Força dos traços horizontais finos: o contraste com o que está acima e abaixo.

    Um limiar fixo de cinza perderia as linhas claras de imagens de baixa resolução.
    """
    media = cv2.blur(255 - img, (comprimento, 1))
    return cv2.morphologyEx(media, cv2.MORPH_TOPHAT, np.ones((max(3, espaco * 2 // 3), 1), np.uint8))


def _conjunto(img: np.ndarray, espaco: int) -> np.ndarray:
    """Para cada ponto, a força de uma pauta cuja primeira linha passasse por ele.

    São cinco traços igualmente espaçados, e só cinco: linhas suplementares de notas agudas
    ou graves, somadas a parte da pauta, também dão cinco, mas deixam outra linha de fora.
    """
    folga = max(1, espaco // 8)
    tracos = cv2.dilate(_tracos(img, espaco, 3 * espaco), np.ones((2 * folga + 1, 1), np.uint8))
    tracos = cv2.copyMakeBorder(tracos, espaco, espaco, 0, 0, cv2.BORDER_CONSTANT, value=0).astype(np.float32)
    total = len(img) - 4 * espaco
    acima, *cinco, abaixo = (tracos[k * espaco: k * espaco + total] for k in range(7))
    return np.minimum.reduce(cinco) - (acima + abaixo) / 2


def localizar_pautas(img: np.ndarray, espaco: int) -> list[tuple[int, int, int, int]]:
    """Retângulo (x, y, largura, altura) das cinco linhas de cada pauta, de cima para baixo.

    Só conta como pauta onde há cinco traços igualmente espaçados: títulos, ligaduras
    e linhas suplementares não formam esse desenho.
    """
    folga = max(1, espaco // 8)
    altura = 4 * espaco
    if len(img) <= altura:
        return []
    cinco = _conjunto(img, espaco)
    fortes = cinco[cinco > 25]
    if not fortes.size:
        return []
    mapa = (cinco > max(25, 0.35 * np.percentile(fortes, 90))).astype(np.uint8)
    mapa = cv2.morphologyEx(mapa, cv2.MORPH_CLOSE, np.ones((2 * folga + 1, 6 * espaco | 1), np.uint8))
    _, _, dados, _ = cv2.connectedComponentsWithStats(mapa)
    achadas = sorted((int(y), int(x), int(w), int(h)) for x, y, w, h, _ in dados[1:]
                     if w >= 3 * espaco and h <= 3 * espaco)
    # Pedaços da mesma pauta, separados por um borrão ou por muitas notas juntas.
    grupos: list[list[int]] = []
    for y, x, w, h in achadas:
        dono = next((g for g in grupos if y < g[3] + 1.5 * espaco and g[1] < y + h + 1.5 * espaco), None)
        if dono is None:
            grupos.append([x, y, x + w, y + h])
        else:
            dono[:] = [min(dono[0], x), min(dono[1], y), max(dono[2], x + w), max(dono[3], y + h)]
    return sorted(((x, y, fim - x, base - y + altura) for x, y, fim, base in grupos
                   if fim - x >= 8 * espaco), key=lambda p: p[1])


def _unidas(img: np.ndarray, a: tuple, b: tuple, espaco: int) -> bool:
    """Um traço liga o começo das duas pautas: são do mesmo sistema, como no piano."""
    fim, inicio = a[1] + a[3], b[1]
    if inicio <= fim:
        return False
    x = min(a[0], b[0])
    faixa = img[fim:inicio, max(0, x - espaco): x + 4 * espaco] < 165
    return bool(faixa.size and faixa.mean(0).max() > 0.9)


def _aplainar(tira: np.ndarray, topo: int, espaco: int) -> np.ndarray:
    """Endireita a pauta de um papel curvo ou torto, coluna a coluna.

    Segue o conjunto das cinco linhas pelo caminho mais forte e sem saltos: barras de colcheia e
    linhas suplementares também são traços, mas ficam a uma linha ou mais de distância.
    """
    alto = max(0, topo - 2 * espaco)
    baixo = min(len(tira) - 4 * espaco, topo + 3 * espaco + 1)
    trechos = tira.shape[1] // espaco
    if baixo - alto < espaco or trechos < 10:
        return tira
    conjunto = _conjunto(tira, espaco)[alto:baixo, :trechos * espaco]
    forca = cv2.resize(conjunto, (trechos, len(conjunto)), interpolation=cv2.INTER_AREA)
    minimo = max(25.0, 0.5 * float(np.median(forca.max(0))))
    # Caminho de maior força da esquerda à direita; cada passo pode subir ou descer pouco.
    passo = max(2, espaco // 4)
    alturas = np.arange(len(forca))
    total, volta = forca[:, 0], []
    for k in range(1, trechos):
        opcoes = np.full((2 * passo + 1, len(forca)), -np.inf, np.float32)
        for d in range(-passo, passo + 1):
            de = alturas + d
            vale = (de >= 0) & (de < len(forca))
            opcoes[d + passo, vale] = total[de[vale]] - abs(d) * minimo / espaco
        volta.append(np.clip(alturas + opcoes.argmax(0) - passo, 0, len(forca) - 1))
        total = opcoes.max(0) + forca[:, k]
    caminho = [int(total.argmax())]
    for origem in reversed(volta):
        caminho.append(int(origem[caminho[-1]]))
    colunas, centro = [], []
    for k, y in enumerate(reversed(caminho)):
        de = max(0, y - passo)
        perto = forca[de: y + passo + 1, k]
        if perto.max() > minimo:
            peso = np.where(perto >= 0.8 * perto.max(), perto, 0)
            colunas.append((k + 0.5) * espaco)
            centro.append(de + float((peso * np.arange(len(peso))).sum() / peso.sum()))
    if len(colunas) < 10:
        return tira
    curva = np.polyfit(colunas, centro, 2)
    dentro = np.clip(np.arange(tira.shape[1]), colunas[0], colunas[-1])
    y = np.polyval(curva, dentro)
    if np.ptp(y) < 2:
        return tira
    mapa_x, mapa_y = np.meshgrid(np.arange(tira.shape[1], dtype=np.float32),
                                 np.arange(len(tira), dtype=np.float32))
    return cv2.remap(tira, mapa_x, mapa_y + (y - y.mean()).astype(np.float32), cv2.INTER_CUBIC,
                     borderValue=255)


def _alargar(tira: np.ndarray, pauta_y: slice, espaco: int) -> np.ndarray:
    """O Audiveris ignora pautas curtas. Repete um pedaço em que só há as linhas."""
    falta = 50 * espaco - tira.shape[1]
    if falta <= 0:
        return tira
    tinta = (tira < 165).sum(0)
    # Janela com menos tinta, longe das pontas: depois da clave, antes da barra final.
    k = max(3, espaco // 3)
    soma = np.convolve(tinta, np.ones(k), "valid")
    dentro = (tira[pauta_y] < 165).sum(0) > 0
    inicio, fim = 4 * espaco, tira.shape[1] - 4 * espaco
    candidatas = [x for x in range(inicio, fim - k) if dentro[x: x + k].all()]
    if not candidatas:
        return tira
    x = min(candidatas, key=lambda c: soma[c])
    pedaco = np.repeat(tira[:, x + k // 2: x + k // 2 + 1], falta, axis=1)
    return np.hstack([tira[:, :x + k // 2], pedaco, tira[:, x + k // 2:]])


class Tira(NamedTuple):
    imagem: np.ndarray
    #: Começo e fim da pauta no recorte, de 0 a 1.
    inicio: float
    fim: float
    #: Recebeu um trecho vazio: as posições no recorte não valem na foto.
    alargada: bool
    #: Pauta na imagem tratada: x, y, largura e altura.
    caixa: tuple[int, int, int, int]


def separar_linhas(img: np.ndarray, espaco: int) -> list[Tira]:
    """Uma imagem por linha da pauta; vazio quando as pautas não são independentes."""
    pautas = localizar_pautas(img, espaco)
    if any(_unidas(img, a, b, espaco) for a, b in zip(pautas, pautas[1:])):
        return []
    tiras = []
    for i, (x, y, w, h) in enumerate(pautas):
        alto = max(y - 6 * espaco, 0 if i == 0 else (pautas[i - 1][1] + pautas[i - 1][3] + y) // 2)
        baixo = min(y + h + 6 * espaco, len(img) if i == len(pautas) - 1
                    else (y + h + pautas[i + 1][1]) // 2)
        # Começa junto com a pauta: a clave entra inteira e o nome do instrumento fica de fora.
        esquerda = max(0, x - espaco // 2)
        cortada = _aplainar(img[alto:baixo, esquerda: x + w + espaco // 2], y - alto, espaco)
        tira = _alargar(cortada, slice(y - alto, y - alto + h), espaco)
        largura = tira.shape[1] + 12 * espaco
        sobra = cortada.shape[1] - (x - esquerda + w)
        tiras.append(Tira(
            cv2.copyMakeBorder(tira, 2 * espaco, 2 * espaco, 6 * espaco, 6 * espaco,
                               cv2.BORDER_CONSTANT, value=255),
            (6 * espaco + x - esquerda) / largura, (largura - 6 * espaco - sobra) / largura,
            tira.shape[1] != cortada.shape[1], (x, y, w, h)))
    return tiras


#: Marca, no MusicXML montado aqui, uma linha que o Audiveris não conseguiu ler.
LINHA_PERDIDA = "linha-nao-lida"
#: Marca uma leitura em que clave e armadura de cada linha foram lidas em separado.
POR_LINHAS = "por-linhas"


def juntar_linhas(leituras: list[str | None]) -> str:
    """Emenda as leituras das linhas em uma parte só, na ordem da página."""
    raiz = ET.Element("score-partwise", {POR_LINHAS: "yes"})
    parte = ET.SubElement(raiz, "part", id="P1")
    for texto in leituras:
        compassos = []
        if texto:
            origem = ET.fromstring(texto).findall("part")
            if origem:
                compassos = max(origem, key=lambda p: len(p.findall("measure/note"))).findall("measure")
        if not any(c.find("note") is not None for c in compassos):
            compassos = [ET.Element("measure", {LINHA_PERDIDA: "yes"})]
        for impressao in compassos[0].findall("print"):
            compassos[0].remove(impressao)
        compassos[0].insert(0, ET.Element("print", {"new-system": "yes"}))
        parte.extend(compassos)
    return ET.tostring(raiz, encoding="unicode")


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


def _executar(exe: Path, pasta: Path, imagens: list[np.ndarray]) -> list[str | None]:
    """Lê as imagens em um só processo. Devolve o MusicXML de cada uma, se houver."""
    pasta.mkdir(parents=True, exist_ok=True)
    for antigo in pasta.iterdir():
        antigo.unlink()
    entradas = []
    for k, img in enumerate(imagens):
        entradas.append(pasta / f"entrada{k:03}.png")
        cv2.imencode(".png", img)[1].tofile(entradas[-1])
    ambiente = {**os.environ, "TESSDATA_PREFIX": str(FERRAMENTAS / "tessdata")}
    with (pasta / "registro.txt").open("wb") as registro:
        p = subprocess.Popen(
            [str(exe), "-batch", "-transcribe", "-export", "-output", str(pasta), *map(str, entradas)],
            stdin=subprocess.DEVNULL, stdout=registro, stderr=subprocess.STDOUT, env=ambiente,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        with _trava:
            _processos.add(p)
        try:
            p.wait(TEMPO_LIMITE)
        except subprocess.TimeoutExpired:
            pass  # Vale o que já foi exportado.
        finally:
            _encerrar(p)
            with _trava:
                _processos.discard(p)

    def saida(entrada: Path) -> str | None:
        # Uma imagem pode gerar mais de um arquivo (movimentos); vale o primeiro.
        for mxl in sorted(pasta.glob(f"{entrada.stem}*.mxl")):
            try:
                return extrair_musicxml(mxl.read_bytes())
            except ErroReconhecimento:
                pass  # Exportação interrompida pelo tempo limite.
        return None

    textos = [saida(e) for e in entradas]
    if any(textos):  # Sem resultado, o registro ajuda a entender a falha.
        shutil.rmtree(pasta, ignore_errors=True)
    return textos


def _guardar_linhas(pasta: Path, tiras: list[Tira], para_original: np.ndarray, espaco: int) -> None:
    """Recorte de cada linha e o lugar dela na foto, para o usuário conferir de perto."""
    pasta.mkdir(parents=True, exist_ok=True)
    for antiga in pasta.glob("linha_*.png"):
        antiga.unlink()
    lugares = []
    for i, tira in enumerate(tiras[:100]):
        cv2.imencode(".png", tira.imagem)[1].tofile(pasta / f"linha_{i:02}.png")
        x, y, w, h = tira.caixa
        cima, baixo = y - 2 * espaco, y + h + 2 * espaco
        cantos = np.float64([[[x, cima], [x + w, cima], [x + w, baixo], [x, baixo]]])
        lugares.append({
            "inicio": round(tira.inicio, 4), "fim": round(tira.fim, 4), "alargada": tira.alargada,
            "quadro": cv2.perspectiveTransform(cantos, para_original)[0].clip(0, 1).round(4).tolist(),
        })
    (pasta / "linhas.json").write_text(json.dumps(lugares), encoding="utf-8")


def reconhecer(dados: bytes, pasta: Path) -> list[str]:
    """Leituras da página: por linhas, em quatro versões, e uma da página inteira.

    A da página inteira traz título, compositor e andamento, e é a única quando as
    pautas formam sistemas, como no piano.
    """
    exe = caminho_audiveris()
    if exe is None:
        raise ErroReconhecimento("O reconhecimento não está instalado neste computador.")
    versoes, para_original = preparar(abrir_imagem(dados))
    # A escala pode ter ficado menor que a pedida, por causa do limite de pixels.
    espacos = [round(espaco_da_pauta(v) or alvo) for v, (alvo, *_) in zip(versoes, VARIANTES)]
    tiras = [separar_linhas(v, e) for v, e in zip(versoes, espacos)]
    por_linhas = bool(tiras[0]) and len({len(x) for x in tiras}) == 1
    _guardar_linhas(pasta, tiras[0] if por_linhas else [], para_original, espacos[0])
    # As pautas são localizadas em cinza; só o que vai para a leitura vira preto e branco.
    paginas = [[t.imagem for t in x] for x in tiras] if por_linhas else [[v] for v in versoes]
    trabalhos = [[_preto_e_branco(v, e) for v in x] if variante[3] else x
                 for x, e, variante in zip(paginas, espacos, VARIANTES)]
    if por_linhas:
        trabalhos.append([versoes[0]])
    simultaneos = max(1, min(len(trabalhos), (os.cpu_count() or 2) // 2))
    with ThreadPoolExecutor(simultaneos) as grupo:
        lidos = list(grupo.map(
            lambda k: _executar(exe, pasta / f"leitura_{k}", trabalhos[k]), range(len(trabalhos))))
    if por_linhas:
        lidos = [[juntar_linhas(x)] for x in lidos[:-1]] + [lidos[-1]]
    leituras = [x for (x,) in lidos if x and "<note" in x]
    if not leituras:
        raise ErroReconhecimento(
            "Não consegui ler notas nesta imagem. Tente uma foto mais próxima, reta e nítida.")
    return leituras
