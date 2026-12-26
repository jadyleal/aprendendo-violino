import pytest
from fastapi.testclient import TestClient

from app.licoes import META
from app.main import criar_app


@pytest.fixture
def banco(tmp_path):
    return tmp_path / "t.db"


def abrir(banco, ip="127.0.0.1", nome="localhost"):
    app = criar_app(banco, frontend=banco.parent / "x", ip_lan="192.168.0.10")
    return TestClient(app, base_url=f"http://{nome}:8000", client=(ip, 1))


def responder(api, certa, topico="pauta"):
    r = api.post(f"/api/licoes/{topico}/respostas", json={"certa": certa})
    assert r.status_code == 200
    return r.json()["seguidas"], r.json()["acesa"]


def test_acende_so_com_acertos_seguidos_e_nao_apaga(banco):
    api = abrir(banco)
    assert api.get("/api/licoes").json() == []
    for k in range(1, META):
        assert responder(api, True) == (k, False)
    assert responder(api, False) == (0, False)
    for k in range(1, META):
        assert responder(api, True) == (k, False)
    assert responder(api, True) == (META, True)
    assert responder(api, False) == (META, True)
    assert responder(api, True) == (META, True)
    assert responder(api, True, "ritmo") == (1, False)
    api = abrir(banco)  # como após reiniciar
    assert api.get("/api/licoes").json() == [
        {"topico": "pauta", "seguidas": META, "acesa": True},
        {"topico": "ritmo", "seguidas": 1, "acesa": False},
    ]


def test_recusa_licao_desconhecida_e_celular_sem_pin(banco):
    api = abrir(banco)
    assert api.post("/api/licoes/xadrez/respostas", json={"certa": True}).status_code == 422
    assert api.post("/api/licoes/pauta/respostas", json={}).status_code == 422
    assert abrir(banco, "192.168.0.20", "192.168.0.10").get("/api/licoes").status_code == 401
