"""Teste isolado do Audiveris. Não faz parte da aplicação.

Uso: python avaliar.py <Audiveris.exe> <pasta das amostras> <pasta de saída>
Requer: opencv-python-headless, pillow

As "fotos" são SIMULADAS (perspectiva, sombra, desfoque, ruído e JPEG a partir da
imagem limpa). Os números não substituem um teste com fotos reais de celular.
"""

import subprocess
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from fractions import Fraction
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SEMITOM = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def ref(texto):
    """'B4:1/2' -> (midi, duração em semínimas). Conferido com a partitura."""
    notas = []
    for item in texto.split():
        nome, dur = item.split(":")
        alter = nome.count("#") - nome.count("b")
        notas.append(((int(nome[-1]) + 1) * 12 + SEMITOM[nome[0]] + alter, Fraction(dur)))
    return notas


_J12 = "B4:1/2 B4:1/2 B4:1 B4:1/2 B4:1/2 B4:1 B4:1/2 D5:1/2 G4:3/4 A4:1/4 B4:1 "
_J3 = "C5:1/2 C5:1/2 C5:3/4 C5:1/4 C5:1/2 B4:1/2 B4:1/2 B4:1/4 B4:1/4 "
_S1 = "F4:3/4 G4:1/4 F4:1/2 D4:3/2 "
_S2 = "G4:1 G4:1/2 Bb4:3/4 A4:1/4 G4:1/2 " + _S1
_M = "G4:1 G4:3/4 G4:1/4 A4:3/4 A4:1/4 F4:3/4 A4:1/4 C5:2 G4:1/2 G4:1/4 "

REFERENCIAS = {
    "jingle_refrao.png": ref(
        _J12 + _J3 + "B4:1/2 A4:1/2 A4:1/2 B4:1/2 A4:1 D5:1 " + _J12 + _J3
        + "D5:1/2 D5:1/2 C5:1/2 A4:1/2 G4:3/2"),
    "stille_nacht.png": ref(
        _S1 * 2 + "C5:1 C5:1/2 A4:3/2 Bb4:1 Bb4:1/2 F4:3/2 " + _S2 * 2
        + "C5:1 C5:1/2 Eb5:3/4 C5:1/4 A4:1/2 Bb4:3/2 D5:3/2 "
          "Bb4:3/4 F4:1/4 D4:1/2 F4:3/4 Eb4:1/4 C4:1/2 Bb3:3"),
    "minuit.png": ref(
        "E4:1/4 E4:1 E4:3/4 G4:1/4 " + _M + "E4:3/4 D4:1/4 "
        "C4:1 E4:3/4 F4:1/4 G4:1 F4:3/4 D4:1/4 C4:2 E4:1 E4:3/4 E4:1/4 "
        + _M + "F#4:3/4 E4:1/4"),
}


def carregar_limpa(caminho):
    """Transparência vira branco: o Audiveris a lê como preto."""
    rgba = Image.open(caminho).convert("RGBA")
    fundo = Image.new("RGBA", rgba.size, "white")
    fundo.alpha_composite(rgba)
    return np.array(fundo.convert("L"))


def simular_foto(img):
    a, l = img.shape
    semente = np.random.default_rng(7)
    alt, larg = 4000, 3000
    if l > a:
        alt, larg = larg, alt
    fator = 0.86 * min(larg / l, alt / a)
    w, h = l * fator, a * fator
    x, y = (larg - w) / 2, (alt - h) / 2
    destino = np.float32([[x + w * .05, y + h * .02], [x + w * .96, y],
                          [x + w, y + h * .98], [x, y + h]])
    origem = np.float32([[0, 0], [l, 0], [l, a], [0, a]])
    m = cv2.getPerspectiveTransform(origem, destino)
    foto = cv2.warpPerspective(img, m, (larg, alt), flags=cv2.INTER_AREA,
                               borderValue=45).astype(np.float32)
    luz = np.linspace(1.0, 0.5, larg)[None, :] * np.linspace(1.0, 0.8, alt)[:, None]
    foto = cv2.GaussianBlur(foto * luz, (0, 0), 1.3) + semente.normal(0, 5, foto.shape)
    foto = np.clip(foto, 0, 255).astype(np.uint8)
    return cv2.imdecode(cv2.imencode(".jpg", foto, [cv2.IMWRITE_JPEG_QUALITY, 82])[1], 0)


def achar_folha(img):
    escala = 800 / max(img.shape)
    mini = cv2.resize(img, None, fx=escala, fy=escala, interpolation=cv2.INTER_AREA)
    mini = cv2.morphologyEx(mini, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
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


def espaco_entre_linhas(img):
    """Soma mais comum de um traço preto com o branco seguinte, nas colunas."""
    _, b = cv2.threshold(img, 0, 1, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    somas = np.zeros(200, int)
    for coluna in b[:, ::7].T:
        trocas = np.flatnonzero(np.diff(coluna.astype(np.int8)))
        inicio = 0 if len(trocas) and coluna[trocas[0] + 1] == 1 else 1
        periodos = np.diff(trocas[inicio::2])
        np.add.at(somas, periodos[(periodos >= 6) & (periodos < 200)], 1)
    return int(somas.argmax())


def preparar(img):
    q = achar_folha(img)
    if q is not None:
        larg = int(max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3])))
        alt = int(max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1])))
        m = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [larg, 0], [larg, alt], [0, alt]]))
        img = cv2.warpPerspective(img, m, (larg, alt), flags=cv2.INTER_CUBIC, borderValue=255)
        borda = max(4, larg // 150)
        img[:borda], img[-borda:], img[:, :borda], img[:, -borda:] = 255, 255, 255, 255
    fundo = cv2.medianBlur(cv2.dilate(img, np.ones((25, 25), np.uint8)), 51)
    img = cv2.divide(img, fundo, scale=255)
    img = cv2.normalize(img, None, 0, 255, cv2.NORM_MINMAX)
    espaco = espaco_entre_linhas(img)
    fator = min(20 / espaco if espaco else 1, (19e6 / img.size) ** 0.5)
    interp = cv2.INTER_AREA if fator < 1 else cv2.INTER_CUBIC
    img = cv2.resize(img, None, fx=fator, fy=fator, interpolation=interp)
    return img, f"folha={'sim' if q is not None else 'nao'} espaco={espaco}px fator={fator:.2f}"


def ler_melodia(arquivos):
    """Nota mais aguda de cada ataque na primeira pauta do primeiro instrumento."""
    melodia = []
    for arquivo in arquivos:
        with zipfile.ZipFile(arquivo) as z:
            nome = next(n for n in z.namelist()
                        if n.endswith(".xml") and not n.startswith("META-INF"))
            raiz = ET.fromstring(z.read(nome))
        parte = raiz.find("part")
        div = 1
        for compasso in parte.iter("measure"):
            tempo = ataque = Fraction(0)
            topo = {}
            for e in compasso:
                if e.tag == "attributes" and e.find("divisions") is not None:
                    div = int(e.findtext("divisions"))
                dur = Fraction(int(e.findtext("duration", "0")), div)
                if e.tag == "backup":
                    tempo -= dur
                elif e.tag == "forward":
                    tempo += dur
                elif e.tag == "note" and e.find("grace") is None:
                    if e.find("chord") is None:
                        ataque, tempo = tempo, tempo + dur
                    p = e.find("pitch")
                    if p is not None and e.findtext("staff", "1") == "1":
                        midi = ((int(p.findtext("octave")) + 1) * 12 + SEMITOM[p.findtext("step")]
                                + int(p.findtext("alter", "0")))
                        topo[ataque] = max(topo.get(ataque, (0, 0)), (midi, dur))
            melodia += [topo[t] for t in sorted(topo)]
    return melodia


def acertos(certo, lido):
    return sum(b.size for b in SequenceMatcher(None, certo, lido, autojunk=False).get_matching_blocks())


def avaliar(tarefa):
    exe, nome, condicao, imagem, nota, saida = tarefa
    pasta = saida / f"{Path(nome).stem}_{condicao}"
    pasta.mkdir(parents=True, exist_ok=True)
    for antigo in pasta.glob("*"):
        antigo.unlink()
    entrada = pasta / "entrada.png"
    cv2.imwrite(str(entrada), imagem)
    t = time.monotonic()
    try:
        r = subprocess.run([exe, "-batch", "-transcribe", "-export", "-output", str(pasta), str(entrada)],
                           capture_output=True, text=True, errors="replace", timeout=90)
        registro = r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        return f"{nome:20} {condicao:12} TEMPO ESGOTADO {nota}"
    (pasta / "registro.txt").write_text(registro, encoding="utf-8")
    seg = time.monotonic() - t
    mxl = sorted(pasta.glob("*.mxl"))
    if not mxl:
        motivo = next((x.split("|")[-1].strip() for x in registro.splitlines() if "WARN" in x
                       and "OCR" not in x), "sem mensagem")
        return f"{nome:20} {condicao:12} FALHOU {seg:3.0f}s {motivo[:90]} {nota}"
    lido = ler_melodia(mxl)
    certo = REFERENCIAS.get(nome)
    if certo is None:
        return f"{nome:20} {condicao:12} exportou {seg:3.0f}s ataques lidos={len(lido)} (sem gabarito) {nota}"
    altura = acertos([n[0] for n in certo], [n[0] for n in lido])
    ambos = acertos(certo, lido)
    return (f"{nome:20} {condicao:12} {seg:3.0f}s altura {altura}/{len(certo)} "
            f"altura+duracao {ambos}/{len(certo)} lidos={len(lido)} {nota}")


def main():
    exe, amostras, saida = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    tarefas = []
    for nome in REFERENCIAS:
        limpa = carregar_limpa(amostras / nome)
        foto = simular_foto(limpa)
        tratada, nota = preparar(foto)
        for condicao, img, n in (("limpa", limpa, ""), ("foto", foto, ""), ("foto_tratada", tratada, nota)):
            tarefas.append((exe, nome, condicao, img, n, saida))
    for extra in sorted(amostras.glob("jingle_1857_p2.*")):
        tratada, nota = preparar(carregar_limpa(extra))
        tarefas.append((exe, extra.name, "tratada", tratada, nota, saida))
    with ThreadPoolExecutor(4) as grupo:
        for linha in grupo.map(avaliar, tarefas):
            print(linha, flush=True)


if __name__ == "__main__":
    main()
