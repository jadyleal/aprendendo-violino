"""Compara formas de ampliar imagens reais de baixa resolução antes do Audiveris.

Uso: python avaliar_reais.py <Audiveris.exe> <pasta fotos> <pasta de saída> [tessdata]
O gabarito inclui pausas e foi transcrito das imagens à mão.
"""

import os
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from pathlib import Path

import cv2
import numpy as np

from avaliar import SEMITOM, acertos, carregar_limpa


def ref(texto):
    eventos = []
    for item in texto.replace("|", " ").split():
        nome, _, dur = item.partition(":")
        midi = None if nome == "r" else (
            (int(nome[-1]) + 1) * 12 + SEMITOM[nome[0]] + nome.count("#"))
        eventos.append((midi, Fraction(dur or "1")))
    return eventos


R4 = "r r r r | "
_J = "C#5 C#5 C#5:2 | "
_J7 = "C#5 E5 A4:1.5 B4:.5 | C#5:2 r r | D5 D5 D5:1.5 D5:.5 | D5 C#5 C#5 C#5:.5 C#5:.5 | "
_H2 = "G4:1.5 G4 G4:.5 A4 A4:.5 F4 A4:.5 | "
_H6 = "r:1.5 r:1.5 E4:1.5 E4 E4:.5 | "
_H11 = "G4:1.5 A4:1.5 D4:1.5 G4:1.5 | "
REFERENCIAS = {
    "Brilha brilha estrelinha.webp": ref(
        R4 * 4 + "D4 r A4 r | A4 A4 A4 r | E5 r A4 r | A4 A4 D4 r | A4 A4 A4 A4 | A4 A4 E5:2 |"
        "A4 A4 A4 A4 | A4 A4 A4 r | D4 r A4 r | A4 A4 A4 r | E5 r A4 r | A4 A4 D4:2 |" + R4),
    "Jingle bell.webp": ref(
        R4 * 4 + _J * 2 + _J7 + "C#5 B4 B4 C#5 | B4:2 r r |" + _J * 2 + _J7
        + "E5 E5 D5 B4 | A4:2 r r | E4 C#5 B4 A4 | E4:2 r E4:.5 E4:.5 | E4 C#5 B4 A4 |"
          "F#4:2 r r | F#4 D5 C#5 B4 | E4:2 r r | E5 E5 D5 B4"),
    "holy night.jpg": ref(
        _H6 + _H2 + "C5:3 G4 G4:.5 E4 D4:.5 | C4:1.5 E4 F4:.5 G4:1.5 F4 D4:.5 | C4:3 r:1.5 r:1.5 |"
        + _H6 + _H2 + "C5:3 G4 G4:.5 F#4 E4:.5 | B4:1.5 G4 A4:.5 B4:1.5 C5 B4:.5 | E4:3 r:1.5 r G4:.5 |"
        + _H11 + "A4 G4:.5 C5 E4:.5 A4:1.5 G4 G4:.5 |" + _H11 + "A4 G4:.5 C5 E4:.5 G4:3 |"
        "C5:3 C5:1.5 B4 A4:.5 | B4:3 B4:1.5 B4:1.5 | D5:3 D5 A4:.5 A4 A4:.5 | C5:3 C5:1.5 r C5:.5 |"
        "E5:3 D5:1.5 D5 G4:.5 | C5:3 C5:1.5 B4 A4:.5 | G4:3 G4 G4:.5 A4 G4:.5 | G4:3 G4:1.5 C5:1.5 |"
        "D5:3 D5:1.5 r G4:.5 | E5:3 E5:1.5 D5:1.5 | C5:3 B4:1.5 C5 D5:.5 | C5:6"),
}


def espaco_pauta(img):
    """Distância entre linhas da pauta com fração de pixel, por autocorrelação das linhas."""
    perfil = (255 - img.astype(np.float32)).mean(1)
    perfil -= cv2.blur(perfil[:, None], (1, 41))[:, 0]
    n = 8
    fino = cv2.resize(perfil[:, None], (1, len(perfil) * n), interpolation=cv2.INTER_CUBIC)[:, 0]
    ac = np.array([float((fino[:-k] * fino[k:]).mean()) for k in range(4 * n, 60 * n)])
    picos = [k for k in range(1, len(ac) - 1) if ac[k] > ac[k - 1] and ac[k] >= ac[k + 1]]
    limite = 0.6 * max(ac[k] for k in picos)
    return next(k for k in picos if ac[k] >= limite) / n + 4


def ampliar(img, alvo, modo):
    fator = alvo / espaco_pauta(img)
    r = cv2.resize(img, None, fx=fator, fy=fator,
                   interpolation=cv2.INTER_LANCZOS4 if "lanczos" in modo else cv2.INTER_CUBIC)
    if "nitido" in modo:
        r = cv2.addWeighted(r, 1.8, cv2.GaussianBlur(r, (0, 0), alvo / 12), -0.8, 0)
    if "borda" in modo:
        r = cv2.copyMakeBorder(r, 60, 60, 60, 60, cv2.BORDER_CONSTANT, value=255)
    return r


def ler(mxl):
    eventos, compassos = [], []
    for arq in mxl:
        with zipfile.ZipFile(arq) as z:
            raiz = ET.fromstring(z.read(next(n for n in z.namelist()
                                             if n.endswith(".xml") and "META" not in n)))
        div = 1
        for m in raiz.find("part").iter("measure"):
            antes = len(eventos)
            for e in m:
                if e.find("divisions") is not None:
                    div = int(e.findtext("divisions"))
                if e.tag != "note" or e.find("grace") is not None or e.find("chord") is not None:
                    continue
                p = e.find("pitch")
                midi = p is not None and ((int(p.findtext("octave")) + 1) * 12
                                          + SEMITOM[p.findtext("step")] + int(p.findtext("alter", "0")))
                eventos.append((midi or None, Fraction(int(e.findtext("duration", "0")), div)))
            compassos.append(len(eventos) - antes)
    return eventos, compassos


def avaliar(t):
    exe, nome, img, rotulo, saida = t
    pasta = saida / f"{Path(nome).stem}_{rotulo}"
    pasta.mkdir(parents=True, exist_ok=True)
    for a in pasta.glob("*"):
        a.unlink()
    cv2.imwrite(str(pasta / "entrada.png"), img)
    t0 = time.monotonic()
    try:
        r = subprocess.run([exe, "-batch", "-transcribe", "-export", "-output", str(pasta),
                            str(pasta / "entrada.png")], capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=80)
        (pasta / "registro.txt").write_text(r.stdout + r.stderr, encoding="utf-8")
    except subprocess.TimeoutExpired:
        return f"{nome[:12]:12} {rotulo:22} TEMPO ESGOTADO"
    lido, comp = ler(sorted(pasta.glob("*.mxl")))
    certo = REFERENCIAS[nome]
    return (f"{nome[:12]:12} {rotulo:22} {time.monotonic() - t0:3.0f}s exatos {acertos(certo, lido)}/{len(certo)}"
            f" altura {acertos([c[0] for c in certo], [x[0] for x in lido])} lidos={len(lido)} compassos={len(comp)}")


def main():
    exe, fotos, saida = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    if len(sys.argv) > 4:
        os.environ["TESSDATA_PREFIX"] = sys.argv[4]
    tarefas = []
    for nome in REFERENCIAS:
        img = carregar_limpa(fotos / nome)
        print(nome, "espaco", espaco_pauta(img), flush=True)
        for alvo, modo in ((20, "cubico"), (20, "lanczos_nitido"), (24, "lanczos_nitido"), (28, "cubico")):
            tarefas.append((exe, nome, ampliar(img, alvo, modo), f"{alvo}_{modo}", saida))
    with ThreadPoolExecutor(6) as g:
        for linha in g.map(avaliar, tarefas):
            print(linha, flush=True)


if __name__ == "__main__":
    main()