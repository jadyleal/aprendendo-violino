import copy

import pytest
from fastapi.testclient import TestClient

from app.db import conectar
from app.main import criar_app


@pytest.fixture
def banco(tmp_path):
    return tmp_path / "teste.db"


@pytest.fixture
def api(banco, tmp_path):
    app = criar_app(banco, frontend=tmp_path / "inexistente", ip_lan="192.168.0.10")
    return TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 5000))


def nota(inicio, letra, oitava, duracao=10080, figura="seminima", **extra):
    return {"inicio": inicio, "duracao": duracao, "tipo": "nota",
            "altura": {"letra": letra, "alteracao": 0, "oitava": oitava}, "figura": figura,
            "pontos": 0, "quialtera": [1, 1], "ligada": False, "digitacao": None, **extra}


@pytest.fixture
def conteudo():
    """2/4 com tercina, ligadura entre compassos, digitação manual e dois andamentos."""
    base = {"tempos": 2, "unidade": 4, "quintas": -1, "modo": "menor", "duracao": 20160}
    tercina = [nota(k * 3360, "D", 4, 3360, "colcheia", quialtera=[3, 2]) for k in range(3)]
    manual = {"corda": "re", "dedo": 4, "posicao": 1, "variante": "normal"}
    return {
        "titulo": "Teste", "compositor": None,
        "andamentos": [{"tick": 0, "bpm": 60, "pulso": 10080}, {"tick": 20160, "bpm": 90, "pulso": 10080}],
        "compassos": [
            {**base, "eventos": [*tercina, nota(10080, "A", 4, ligada=True, digitacao=manual)]},
            {**base, "eventos": [nota(0, "A", 4, 20160, "minima")]},
        ],
    }


def test_criar_e_ler_preserva_tudo(api, conteudo):
    criada = api.post("/api/partituras", json=conteudo)
    assert criada.status_code == 201
    lida = api.get(f"/api/partituras/{criada.json()['id']}").json()
    assert {k: lida[k] for k in conteudo} == conteudo
    assert (lida["origem"], lida["revisao"]) == ("criada", 1)
    # A nota ligada conta uma vez.
    resumo = next(p for p in api.get("/api/partituras").json() if p["id"] == lida["id"])
    assert resumo["notas"] == 4


def test_alterar_guarda_a_revisao_anterior(api, banco, conteudo):
    p = api.post("/api/partituras", json=conteudo).json()
    novo = {**conteudo, "titulo": "  Outro  ", "compassos": conteudo["compassos"][1:],
            "andamentos": conteudo["andamentos"][:1], "revisao": 1}
    r = api.put(f"/api/partituras/{p['id']}", json=novo).json()
    assert (r["titulo"], r["revisao"], len(r["compassos"])) == ("Outro", 2, 1)
    with conectar(banco) as con:
        antiga = con.execute("SELECT content FROM score_revision WHERE score_id = ?", (p["id"],)).fetchall()
    assert len(antiga) == 1 and '"titulo":"Teste"' in antiga[0][0]


def test_conflito_nao_sobrescreve(api, conteudo):
    p = api.post("/api/partituras", json=conteudo).json()
    url = f"/api/partituras/{p['id']}"
    assert api.put(url, json={**conteudo, "titulo": "A", "revisao": 1}).status_code == 200
    assert api.put(url, json={**conteudo, "titulo": "B", "revisao": 1}).status_code == 409
    assert api.get(url).json()["titulo"] == "A"


def _mudar(caminho, valor):
    def aplicar(c):
        for chave in caminho[:-1]:
            c = c[chave]
        c[caminho[-1]] = valor
    return aplicar


@pytest.mark.parametrize("mudanca", [
    _mudar(["titulo"], "   "),
    _mudar(["compassos"], []),
    _mudar(["andamentos", 0, "tick"], 5),
    _mudar(["compassos", 0, "duracao"], 30240),
    _mudar(["compassos", 1, "eventos", 0, "inicio"], 10),
    _mudar(["compassos", 1, "eventos", 0, "duracao"], 10080),
    _mudar(["compassos", 1, "eventos", 0, "altura", "letra"], "B"),  # quebra a ligadura
    _mudar(["compassos", 1, "eventos", 0, "ligada"], True),  # não há nota seguinte
    _mudar(["compassos", 1, "eventos", 0, "altura"], None),
    _mudar(["compassos", 0, "eventos", 3, "digitacao", "dedo"], 0),
])
def test_recusa_conteudo_invalido(api, conteudo, mudanca):
    c = copy.deepcopy(conteudo)
    mudanca(c)
    assert api.post("/api/partituras", json=c).status_code == 422
    assert len(api.get("/api/partituras").json()) == 1


def test_apagar_e_inexistente(api, conteudo):
    p = api.post("/api/partituras", json=conteudo).json()
    url = f"/api/partituras/{p['id']}"
    assert api.delete(url).status_code == 204
    assert api.get(url).status_code == 404
    assert api.delete(url).status_code == 404
    assert api.put(url, json={**conteudo, "revisao": 1}).status_code == 404


def test_edicao_pela_rede_exige_pin(api, conteudo):
    celular = TestClient(api.app, base_url="http://192.168.0.10:8000", client=("192.168.0.20", 1))
    assert celular.get("/api/partituras/1").status_code == 401
    assert celular.post("/api/partituras", json=conteudo).status_code == 401
    assert celular.put("/api/partituras/1", json={**conteudo, "revisao": 1}).status_code == 401
    assert celular.delete("/api/partituras/1").status_code == 401
