import io
import threading
import time
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import criar_app
from app.reconhecimento import (
    ErroReconhecimento, abrir_imagem, espaco_da_pauta, extrair_musicxml, preparar,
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
    assert r["paginas"] == [{"nome": "foto0.jpg", "tipo": "imagem", "erro": None, "leituras": [XML]}]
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
    assert espaco_da_pauta(preparar(img)[0]) == pytest.approx(20, abs=0.6)


def test_imagem_sem_pauta_e_recusada():
    with pytest.raises(ErroReconhecimento, match="pautas"):
        preparar(Image.new("RGB", (800, 600), "white"))


def test_musicxml_utf16():
    assert "score-partwise" in extrair_musicxml(XML.encode("utf-16"))