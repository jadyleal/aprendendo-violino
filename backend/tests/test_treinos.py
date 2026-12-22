import pytest
from fastapi.testclient import TestClient

from app.main import criar_app

A, B = "a" * 32, "b" * 32


@pytest.fixture
def banco(tmp_path):
    return tmp_path / "t.db"


def abrir(banco, ip="127.0.0.1", nome="localhost"):
    app = criar_app(banco, frontend=banco.parent / "x", ip_lan="192.168.0.10")
    return TestClient(app, base_url=f"http://{nome}:8000", client=(ip, 1))


@pytest.fixture
def api(banco):
    return abrir(banco)


def sessao(**mudancas):
    return {"partitura": 1, "segundos": 60, "velocidade": 80, "modo": "continuo",
            "trecho": None, "compasso": 3, **mudancas}


def gravar(api, id=A, **mudancas):
    return api.put(f"/api/sessoes/{id}", json=sessao(**mudancas)).status_code


def test_favorita_persiste_e_nao_muda_a_revisao(api, banco):
    assert api.put("/api/partituras/1/favorita", json={"favorita": True}).status_code == 204
    api = abrir(banco)  # como após reiniciar
    assert api.get("/api/partituras").json()[0]["favorita"] is True
    assert api.get("/api/partituras/1").json()["revisao"] == 1
    assert api.put("/api/partituras/99/favorita", json={"favorita": True}).status_code == 404


def test_sessao_aparece_no_historico_e_na_retomada(api, banco):
    assert gravar(api, trecho={"de": 1, "ate": 2}) == 204
    api = abrir(banco)
    h = api.get("/api/sessoes").json()
    assert (h["total_segundos"], h["total_sessoes"]) == (60, 1)
    s = h["sessoes"][0]
    assert (s["titulo"], s["segundos"], s["trecho"]) == ("Primeiros Passos", 60, {"de": 1, "ate": 2})
    assert api.get("/api/partituras/1/retomada").json() == {"compasso": 3}
    p = api.get("/api/partituras").json()[0]
    assert (p["segundos_treinados"], p["retomar_compasso"]) == (60, 3)
    assert p["ultimo_treino"]


def test_reenvio_atualiza_a_mesma_sessao_e_atrasado_nao_volta(api):
    gravar(api)
    gravar(api, segundos=90, compasso=5)
    gravar(api, segundos=70, compasso=4)
    h = api.get("/api/sessoes").json()
    assert (h["total_segundos"], len(h["sessoes"])) == (90, 1)
    assert api.get("/api/partituras/1/retomada").json() == {"compasso": 5}


def test_retomada_usa_a_sessao_mais_recente(api):
    gravar(api, A, compasso=5)
    gravar(api, B, compasso=None)  # terminou a música
    assert api.get("/api/partituras/1/retomada").json() == {"compasso": None}
    assert api.get("/api/partituras").json()[0]["segundos_treinados"] == 120


def test_sem_treino_nao_ha_retomada(api):
    assert api.get("/api/partituras/1/retomada").json() == {"compasso": None}
    p = api.get("/api/partituras").json()[0]
    assert (p["segundos_treinados"], p["ultimo_treino"]) == (0, None)


def test_historico_sobrevive_a_partitura_apagada(api):
    gravar(api)
    assert api.delete("/api/partituras/1").status_code == 204
    s = api.get("/api/sessoes").json()["sessoes"][0]
    assert (s["partitura"], s["titulo"]) == (None, "Primeiros Passos")
    assert gravar(api, B) == 404


@pytest.mark.parametrize("mudancas", [
    {"segundos": -1}, {"velocidade": 300}, {"modo": "outro"}, {"compasso": -1},
    {"trecho": {"de": 3, "ate": 1}}, {"acertos": 10},
])
def test_recusa_sessao_invalida(api, mudancas):
    assert gravar(api, **mudancas) == 422


def test_recusa_identificador_invalido(api):
    assert gravar(api, "x" * 32) == 422
    assert gravar(api, "a" * 10) == 422


def test_celular_ve_o_mesmo_historico_com_pin(api, banco):
    gravar(api)
    celular = abrir(banco, "192.168.0.20", "192.168.0.10")
    assert celular.get("/api/sessoes").status_code == 401
    assert gravar(celular, B) == 401
    celular.post("/api/acesso", json={"pin": api.get("/api/acesso").json()["pin"]})
    assert celular.get("/api/sessoes").json() == api.get("/api/sessoes").json()


def test_tom_persiste_sem_mudar_a_partitura(api, banco):
    antes = api.get("/api/partituras/1").json()
    assert antes["tom"] is None
    assert api.put("/api/partituras/1/tom", json={"quintas": -3}).status_code == 204
    api = abrir(banco)
    assert api.get("/api/partituras/1").json() == {**antes, "tom": -3}
    assert api.get("/api/partituras").json()[0]["tom"] == -3
    # Editar mantém o tom escolhido.
    novo = {k: antes[k] for k in ("titulo", "compositor", "andamentos", "compassos", "revisao")}
    assert api.put("/api/partituras/1", json=novo).json()["tom"] == -3
    assert api.put("/api/partituras/1/tom", json={"quintas": None}).status_code == 204
    assert api.get("/api/partituras/1").json()["tom"] is None
    assert api.put("/api/partituras/1/tom", json={"quintas": 8}).status_code == 422
    assert api.put("/api/partituras/99/tom", json={"quintas": 1}).status_code == 404
