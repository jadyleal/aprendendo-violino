import io
import json
import threading
import time
import xml.etree.ElementTree as ET
import zipfile

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import criar_app
from app.reconhecimento import (
    LINHA_PERDIDA, POR_LINHAS, ErroReconhecimento, _guardar_linhas, abrir_imagem, espaco_da_pauta,
    extrair_musicxml, juntar_linhas, localizar_pautas, preparar, separar_linhas,
)

XML = '<?xml version="1.0"?><score-partwise><part id="P1"><measure><note/></measure></part></score-partwise>'


def pauta(espaco=12, tamanho=(900, 600), fundo="white"):
    img = Image.new("RGB", tamanho, fundo)
    d = ImageDraw.Draw(img)
    for topo in range(80, tamanho[1] - 8 * espaco, 10 * espaco):
        for k in range(5):
            d.line([(40, topo + k * espaco), (tamanho[0] - 40, topo + k * espaco)], fill="black", width=2)
    return img


def em_bytes(img, formato="PNG", **extra):
    s = io.BytesIO()
    img.save(s, formato, **extra)
    return s.getvalue()


@pytest.fixture
def ambiente(tmp_path):
    """API com um reconhecedor falso: devolve o que estiver em `resposta`."""
    class Ambiente:
        resposta = [XML]
        liberar = threading.Event()

        def __init__(self):
            self.liberar.set()
            self.banco = tmp_path / "dados" / "t.db"
            self.abrir()

        def reconhecer(self, dados, pasta):
            self.liberar.wait(5)
            if isinstance(self.resposta, Exception):
                raise self.resposta
            return self.resposta

        def abrir(self):
            app = criar_app(self.banco, frontend=tmp_path / "x", ip_lan="192.168.0.10",
                            reconhecedor=self.reconhecer)
            self.api = TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 1))

        def enviar(self, *arquivos):
            job = self.api.post("/api/importacoes").json()["id"]
            for k, dados in enumerate(arquivos):
                r = self.api.put(f"/api/importacoes/{job}/paginas/{k}?nome=foto{k}.jpg", content=dados)
                assert r.status_code == 204, r.text
            assert self.api.post(f"/api/importacoes/{job}/iniciar").status_code == 202
            return job

        def esperar(self, job, *estados):
            for _ in range(200):
                r = self.api.get(f"/api/importacoes/{job}").json()
                if r["estado"] in estados:
                    return r
                time.sleep(0.02)
            raise AssertionError(r)

    return Ambiente()


def conteudo(api):
    p = api.get("/api/partituras/1").json()
    return {k: p[k] for k in ("titulo", "compositor", "andamentos", "compassos")}


def test_foto_vira_partitura_e_guarda_o_original(ambiente):
    foto = em_bytes(pauta())
    job = ambiente.enviar(foto)
    r = ambiente.esperar(job, "pronta")
    assert r["paginas"] == [{"nome": "foto0.jpg", "tipo": "imagem", "erro": None, "leituras": [XML],
                             "linhas": [], "desatualizada": False}]
    api = ambiente.api
    assert (ambiente.banco.parent / "importacoes" / str(job) / "pagina_0" / "original").read_bytes() == foto
    assert api.get(f"/api/importacoes/{job}/paginas/0/imagem").headers["content-type"] == "image/jpeg"
    p = api.post(f"/api/importacoes/{job}/partitura", json=conteudo(api))
    assert p.status_code == 201
    assert (p.json()["origem"], p.json()["importacao"]) == ("importada", job)
    assert api.post(f"/api/importacoes/{job}/partitura", json=conteudo(api)).status_code == 409
    assert api.get("/api/importacoes").json()["itens"] == []
    assert api.delete(f"/api/importacoes/{job}").status_code == 409
    # Apagar a partitura leva o original junto.
    assert api.delete(f"/api/partituras/{p.json()['id']}").status_code == 204
    assert not (ambiente.banco.parent / "importacoes" / str(job)).exists()


def test_falha_mostra_o_motivo_e_pode_tentar_de_novo(ambiente):
    ambiente.resposta = ErroReconhecimento("Sem pautas.")
    job = ambiente.enviar(em_bytes(pauta()))
    assert ambiente.esperar(job, "falhou")["erro"] == "Sem pautas."
    ambiente.resposta = [XML]
    assert ambiente.api.post(f"/api/importacoes/{job}/iniciar").status_code == 202
    ambiente.esperar(job, "pronta")


def test_foto_lida_pelo_leitor_antigo_pode_ser_lida_de_novo(ambiente):
    job = ambiente.enviar(em_bytes(pauta()))
    ambiente.esperar(job, "pronta")
    pasta = ambiente.banco.parent / "importacoes" / str(job) / "pagina_0"
    (pasta / "leituras.json").write_text(json.dumps([XML]), encoding="utf-8")
    pagina = ambiente.esperar(job, "pronta")["paginas"][0]
    assert (pagina["leituras"], pagina["desatualizada"]) == ([XML], True)
    assert ambiente.api.post(f"/api/importacoes/{job}/iniciar").status_code == 202
    assert ambiente.esperar(job, "pronta")["paginas"][0]["desatualizada"] is False


def test_recorte_de_cada_linha(ambiente):
    job = ambiente.enviar(em_bytes(pauta()))
    ambiente.esperar(job, "pronta")
    pasta = ambiente.banco.parent / "importacoes" / str(job) / "pagina_0"
    img = desenhar_pautas([300, 700, 1100])
    metade = np.diag([1 / img.shape[1], 1 / img.shape[0], 1.0])
    tiras = separar_linhas(img, 20)
    _guardar_linhas(pasta, tiras, metade, 20)
    _guardar_linhas(pasta, tiras[:2], metade, 20)
    linhas = ambiente.esperar(job, "pronta")["paginas"][0]["linhas"]
    assert len(linhas) == 2
    assert linhas[0]["quadro"][0] == pytest.approx([100 / 1600, 260 / img.shape[0]], abs=0.01)
    assert 0 < linhas[0]["inicio"] < 0.1 < 0.9 < linhas[0]["fim"] < 1
    (pasta / "linhas.json").unlink()  # como na versão anterior do leitor
    assert [x["quadro"] for x in ambiente.esperar(job, "pronta")["paginas"][0]["linhas"]] == [None, None]
    url = f"/api/importacoes/{job}/paginas/0/linhas"
    assert ambiente.api.get(f"{url}/1").headers["content-type"] == "image/png"
    assert ambiente.api.get(f"{url}/2").status_code == 404


def desenhar_pautas(topos, espaco=20, largura=1600):
    img = np.full((topos[-1] + 12 * espaco, largura), 255, np.uint8)
    for topo in topos:
        for k in range(5):
            cv2.line(img, (100, topo + k * espaco), (largura - 100, topo + k * espaco), 0, 2)
    return img


def test_localiza_so_o_que_tem_cinco_linhas():
    img = desenhar_pautas([300, 700, 1100])
    cv2.putText(img, "Jingle Bells", (500, 120), cv2.FONT_HERSHEY_TRIPLEX, 3, 0, 5)
    cv2.line(img, (200, 560), (1300, 560), 0, 3)  # uma linha solta não é pauta
    pautas = localizar_pautas(img, 20)
    assert [round(y / 100) for _, y, _, _ in pautas] == [3, 7, 11]
    tiras = separar_linhas(img, 20)
    assert len(tiras) == 3
    # A clave encosta no começo da pauta: ele tem de estar inteiro no recorte.
    assert all(x <= 100 for x, _, _, _ in pautas)


def desenhar_notas_agudas(img, topo, espaco=20):
    """Notas na terceira linha suplementar e barras duplas de semicolcheia, como em Vivaldi."""
    for x in range(400, img.shape[1] - 250, 60):
        for k in (1, 2, 3):
            cv2.line(img, (x - 18, topo - k * espaco), (x + 18, topo - k * espaco), 0, 2)
        cv2.ellipse(img, (x, topo - 3 * espaco), (12, 9), -20, 0, 360, 0, -1)
        cv2.line(img, (x - 11, topo - 3 * espaco), (x - 11, topo + 2 * espaco), 0, 2)
    for y in (topo + espaco + 6, topo + 2 * espaco + 6):
        cv2.rectangle(img, (389, y - 5), (1100, y + 5), 0, -1)


def test_notas_agudas_nao_deslocam_nem_entortam_a_pauta():
    img = desenhar_pautas([300, 700, 1100])
    desenhar_notas_agudas(img, 700)
    assert localizar_pautas(img, 20)[1][1] == pytest.approx(700, abs=6)
    linhas = np.flatnonzero((separar_linhas(img, 20)[1].imagem[:, 200:300] < 128).mean(1) > 0.9)
    fim = np.flatnonzero((separar_linhas(img, 20)[1].imagem[:, -300:-240] < 128).mean(1) > 0.9)
    assert linhas.size and np.array_equal(linhas, fim)  # reta de ponta a ponta


def test_papel_curvo_com_notas_agudas_fica_reto():
    img = desenhar_pautas([300, 700, 1100])
    desenhar_notas_agudas(img, 700)
    x, y = np.meshgrid(np.arange(img.shape[1], dtype=np.float32), np.arange(len(img), dtype=np.float32))
    curva = cv2.remap(img, x, y + 30 * np.sin(np.pi * x / img.shape[1]).astype(np.float32),
                      cv2.INTER_CUBIC, borderValue=255)
    tira = separar_linhas(curva, 20)[1].imagem
    altura = [np.flatnonzero((tira[:, a: a + 20] < 128).mean(1) > 0.9)[-1] for a in (240, 760, 1300)]
    assert np.ptp(altura) <= 5


def test_posicao_volta_para_a_foto_torta():
    folha = cv2.cvtColor(desenhar_pautas([300, 700, 1100]), cv2.COLOR_GRAY2BGR)
    alt, larg = folha.shape[:2]
    cantos = np.float32([[180, 150], [1500, 90], [1620, 1350], [100, 1290]])
    m = cv2.getPerspectiveTransform(np.float32([[0, 0], [larg, 0], [larg, alt], [0, alt]]), cantos)
    foto = cv2.warpPerspective(folha, m, (1750, 1450), borderValue=(60, 60, 60))
    versoes, para_original = preparar(Image.fromarray(foto))
    e = round(espaco_da_pauta(versoes[0]))
    x, y, _, _ = separar_linhas(versoes[0], e)[1].caixa
    achado = cv2.perspectiveTransform(np.float64([[[x, y]]]), para_original)[0, 0] * [1750, 1450]
    esperado = cv2.perspectiveTransform(np.float32([[[100, 700]]]), m)[0, 0]
    assert np.abs(achado - esperado).max() < 25


def test_pautas_ligadas_como_no_piano_nao_sao_separadas():
    img = desenhar_pautas([300, 500])
    cv2.line(img, (100, 300), (100, 580), 0, 3)
    assert len(localizar_pautas(img, 20)) == 2
    assert separar_linhas(img, 20) == []


def test_linhas_viram_uma_parte_e_a_perdida_fica_marcada():
    raiz = ET.fromstring(juntar_linhas([XML, None, XML]))
    medidas = raiz.findall("part/measure")
    assert raiz.get(POR_LINHAS) == "yes"
    assert [m.get(LINHA_PERDIDA) for m in medidas] == [None, "yes", None]
    assert all(m[0].tag == "print" and m[0].get("new-system") == "yes" for m in medidas)


def test_erro_inesperado_nao_derruba_a_fila(ambiente):
    ambiente.resposta = RuntimeError("defeito")
    job = ambiente.enviar(em_bytes(pauta()))
    assert "inesperado" in ambiente.esperar(job, "falhou")["erro"]
    ambiente.resposta = [XML]
    ambiente.esperar(ambiente.enviar(em_bytes(pauta())), "pronta")


def test_retoma_trabalho_interrompido(ambiente):
    ambiente.liberar.clear()
    job = ambiente.enviar(em_bytes(pauta()))
    ambiente.esperar(job, "processando")
    ambiente.abrir()  # como se o servidor tivesse reiniciado
    ambiente.liberar.set()
    ambiente.esperar(job, "pronta")


def test_musicxml_direto_nao_passa_pelo_reconhecimento(ambiente):
    ambiente.resposta = RuntimeError("não deveria ser chamado")
    s = io.BytesIO()
    with zipfile.ZipFile(s, "w") as z:
        z.writestr("META-INF/container.xml", "<container/>")
        z.writestr("musica.xml", XML)
    r = ambiente.esperar(ambiente.enviar(s.getvalue(), XML.encode()), "pronta")
    assert [p["leituras"] for p in r["paginas"]] == [[XML], [XML]]


@pytest.mark.parametrize("dados", [b"", b"texto qualquer", b"%PDF-1.7", b"PK\x03\x04lixo", b"<html></html>"])
def test_recusa_arquivo_invalido(ambiente, dados):
    api = ambiente.api
    job = api.post("/api/importacoes").json()["id"]
    assert api.put(f"/api/importacoes/{job}/paginas/0?nome=../../x", content=dados).status_code == 422
    assert api.post(f"/api/importacoes/{job}/iniciar").status_code == 422
    assert api.put(f"/api/importacoes/{job}/paginas/20", content=em_bytes(pauta())).status_code == 422


def test_importacao_exige_pin_pela_rede(ambiente):
    celular = TestClient(ambiente.api.app, base_url="http://192.168.0.10:8000", client=("192.168.0.20", 1))
    assert celular.get("/api/importacoes").status_code == 401
    assert celular.post("/api/importacoes").status_code == 401
    assert celular.put("/api/importacoes/1/paginas/0", content=b"x").status_code == 401


def test_transparencia_vira_branco_e_rotacao_da_camera_e_aplicada():
    img = Image.new("RGBA", (40, 20), (0, 0, 0, 0))
    assert abrir_imagem(em_bytes(img)).getpixel((5, 5)) == (255, 255, 255)
    exif = Image.Exif()
    exif[274] = 6
    assert abrir_imagem(em_bytes(pauta(), "JPEG", exif=exif)).size == (600, 900)


@pytest.mark.parametrize("espaco", [8, 12, 25])
def test_mede_e_normaliza_a_pauta(espaco):
    import numpy as np
    img = pauta(espaco, (1000, 900))
    assert espaco_da_pauta(np.array(img.convert("L"))) == pytest.approx(espaco, abs=0.3)
    assert espaco_da_pauta(preparar(img)[0][0]) == pytest.approx(20, abs=0.6)


def test_imagem_sem_pauta_e_recusada():
    with pytest.raises(ErroReconhecimento, match="pautas"):
        preparar(Image.new("RGB", (800, 600), "white"))


def test_musicxml_utf16():
    assert "score-partwise" in extrair_musicxml(XML.encode("utf-16"))