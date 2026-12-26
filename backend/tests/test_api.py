import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app import acesso
from app.db import conectar, migrar
from app.main import criar_app
from app.rede import descobrir_ip_lan, eh_endereco_domestico

IP_LAN = "192.168.0.10"


@pytest.fixture
def banco(tmp_path):
    return tmp_path / "dados" / "teste.db"


@pytest.fixture
def app(banco, tmp_path):
    return criar_app(banco, frontend=tmp_path / "inexistente", ip_lan=IP_LAN)


@pytest.fixture
def computador(app):
    return TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 5000))


@pytest.fixture
def celular(app):
    return TestClient(app, base_url=f"http://{IP_LAN}:8000", client=("192.168.0.20", 5000))


def test_celular_e_computador_veem_a_mesma_biblioteca(computador, celular):
    estado = computador.get("/api/acesso").json()
    assert estado["endereco_celular"] == f"http://{IP_LAN}:8000"
    assert celular.post("/api/acesso", json={"pin": estado["pin"]}).status_code == 200
    lista = celular.get("/api/partituras").json()
    assert lista == computador.get("/api/partituras").json()
    assert lista[0]["titulo"] == "Primeiros Passos"
    assert (lista[0]["compassos"], lista[0]["notas"], lista[0]["bpm"]) == (8, 26, 72)
    assert (lista[0]["formula_compasso"], lista[0]["tonalidade_quintas"]) == ("4/4", 2)


def test_celular_sem_pin_nao_acessa_nem_ve_o_pin(celular):
    assert celular.get("/api/partituras").status_code == 401
    assert celular.get("/api/acesso").json() == {
        "liberado": False, "endereco_celular": None, "pin": None, "seguro": False}
    celular.cookies.set(acesso.COOKIE, "inventado")
    assert celular.get("/api/partituras").status_code == 401


def test_cabecalho_nao_forja_origem_local(celular):
    r = celular.get("/api/partituras", headers={"X-Forwarded-For": "127.0.0.1"})
    assert r.status_code == 401


def test_bloqueia_apos_tentativas_erradas(computador, celular):
    pin = computador.get("/api/acesso").json()["pin"]
    codigos = [celular.post("/api/acesso", json={"pin": "errado"}).status_code
               for _ in range(acesso.MAX_FALHAS)]
    assert codigos == [401] * (acesso.MAX_FALHAS - 1) + [429]
    assert celular.post("/api/acesso", json={"pin": pin}).status_code == 429


def test_recusa_host_e_origem_estranhos(computador):
    assert computador.get("/api/partituras", headers={"Host": "mau.exemplo"}).status_code == 400
    r = computador.post("/api/acesso", json={"pin": "0"}, headers={"Origin": "http://mau.exemplo"})
    assert r.status_code == 403


def test_dados_e_sessao_persistem_apos_reinicio(app, banco, tmp_path, computador, celular):
    pin = computador.get("/api/acesso").json()["pin"]
    celular.post("/api/acesso", json={"pin": pin})
    novo = criar_app(banco, frontend=tmp_path / "inexistente", ip_lan=IP_LAN)
    outro = TestClient(novo, base_url=f"http://{IP_LAN}:8000", client=("192.168.0.20", 5000),
                       cookies=dict(celular.cookies))
    assert len(outro.get("/api/partituras").json()) == 1


def test_exemplo_preenche_todos_os_compassos(app, banco):
    with conectar(banco) as con:
        for m in con.execute("SELECT id, length_ticks FROM measure").fetchall():
            fim = 0
            for e in con.execute(
                "SELECT * FROM event WHERE measure_id = ? ORDER BY onset_ticks", (m["id"],)
            ):
                assert e["onset_ticks"] == fim
                fim += e["duration_ticks"]
            assert fim == m["length_ticks"]


def test_banco_recusa_altura_incoerente(app, banco):
    with pytest.raises(sqlite3.IntegrityError), conectar(banco) as con:
        con.execute("UPDATE event SET pitch_midi = pitch_midi + 1 WHERE kind = 'nota'")


def test_apagar_partitura_apaga_os_eventos(app, banco):
    with conectar(banco) as con:
        con.execute("DELETE FROM score")
    with conectar(banco) as con:
        assert con.execute("SELECT count(*) FROM event").fetchone()[0] == 0


def test_migracao_com_erro_e_desfeita(tmp_path):
    pasta = tmp_path / "m"
    pasta.mkdir()
    (pasta / "001_a.sql").write_text("CREATE TABLE a (x);", encoding="utf-8")
    (pasta / "002_b.sql").write_text("CREATE TABLE b (x); INVALIDO;", encoding="utf-8")
    with pytest.raises(sqlite3.Error):
        migrar(tmp_path / "x.db", pasta)
    with conectar(tmp_path / "x.db") as con:
        assert con.execute("PRAGMA user_version").fetchone()[0] == 1
        tabelas = [r[0] for r in con.execute("SELECT name FROM sqlite_master")]
    assert tabelas == ["a"]


def test_ignora_vpn(monkeypatch):
    assert eh_endereco_domestico("192.168.15.8")
    assert not eh_endereco_domestico("26.1.2.3")
    monkeypatch.setenv("VIOLINO_IP_LAN", "26.1.2.3")
    with pytest.raises(ValueError):
        descobrir_ip_lan()


def test_pedidos_simultaneos(app, banco):
    """O FastAPI pode abrir e usar a conexão em threads diferentes."""
    def pedir(_):
        cliente = TestClient(app, base_url="http://localhost:8000", client=("127.0.0.1", 5000))
        return [cliente.get(f"/api/{rota}").status_code for rota in ("acesso", "partituras") * 5]

    with ThreadPoolExecutor(8) as grupo:
        assert {c for r in grupo.map(pedir, range(16)) for c in r} == {200}


def test_conexao_pode_trocar_de_thread(app, banco):
    with conectar(banco) as con, ThreadPoolExecutor(1) as grupo:
        assert grupo.submit(lambda: con.execute("SELECT 1").fetchone()[0]).result() == 1