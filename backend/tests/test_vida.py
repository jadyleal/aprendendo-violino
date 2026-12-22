import time

import pytest
from fastapi.testclient import TestClient

from app.db import conectar
from app.main import criar_app
from app.vida import OCIOSO_SEGUNDOS, Vida


@pytest.fixture
def cena(tmp_path):
    class Cena:
        agora = 1000.0
        fins = 0

        def encerrar(self):
            self.fins += 1

        def esperar_fim(self, segundos=2.0):
            limite = time.monotonic() + segundos
            while not self.fins and time.monotonic() < limite:
                time.sleep(0.01)
            return self.fins

    c = Cena()
    c.vida = Vida(c.encerrar, relogio=lambda: c.agora, intervalo=0.02)
    c.banco = tmp_path / "t.db"
    app = criar_app(c.banco, frontend=tmp_path / "x", ip_lan="192.168.0.10", vida=c.vida)
    c.pc = TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 1))
    c.cel = TestClient(app, base_url="http://192.168.0.10:8000", client=("192.168.0.20", 1))
    c.cel.post("/api/acesso", json={"pin": c.pc.get("/api/acesso").json()["pin"]})
    c.agora += OCIOSO_SEGUNDOS
    return c


def test_desliga_na_hora_e_so_pelo_computador(cena):
    assert cena.pc.get("/api/aplicativo").json() == {
        "aplicativo": True, "celular": False, "lendo_foto": False}
    assert cena.cel.post("/api/aplicativo/encerrar", json={"esperar": False}).status_code == 403
    outro_site = {"Origin": "http://exemplo.com"}
    assert cena.pc.post("/api/aplicativo/encerrar", json={"esperar": False},
                        headers=outro_site).status_code == 403
    assert cena.fins == 0
    assert cena.pc.post("/api/aplicativo/encerrar", json={"esperar": False}).status_code == 204
    assert cena.fins == 1


def test_espera_o_celular_parar(cena):
    cena.cel.get("/api/partituras")
    assert cena.pc.get("/api/aplicativo").json()["celular"] is True
    cena.pc.post("/api/aplicativo/encerrar", json={"esperar": True})
    assert cena.esperar_fim(0.2) == 0
    cena.agora += OCIOSO_SEGUNDOS
    assert cena.esperar_fim() == 1


def test_espera_a_foto_e_reabrir_cancela(cena):
    with conectar(cena.banco) as con:
        con.execute("INSERT INTO import_job (status) VALUES ('processando')")
    assert cena.pc.get("/api/aplicativo").json()["lendo_foto"] is True
    cena.pc.post("/api/aplicativo/encerrar", json={"esperar": True})
    assert cena.esperar_fim(0.2) == 0
    cena.pc.post("/api/aplicativo/manter", json={})
    with conectar(cena.banco) as con:
        con.execute("DELETE FROM import_job")
    assert cena.esperar_fim(0.3) == 0
    cena.pc.post("/api/aplicativo/encerrar", json={"esperar": True})
    assert cena.esperar_fim() == 1


def test_aberto_pelo_console_nao_e_desligado_pela_janela(tmp_path):
    app = criar_app(tmp_path / "t.db", frontend=tmp_path / "x")
    pc = TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 1))
    assert pc.get("/api/aplicativo").json()["aplicativo"] is False
    assert pc.post("/api/aplicativo/manter", json={}).status_code == 204
    assert pc.post("/api/aplicativo/encerrar", json={"esperar": False}).status_code == 409
