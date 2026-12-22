import io
import json
import sqlite3
import zipfile

import pytest
from fastapi.testclient import TestClient

from app import copia
from app.main import criar_app
from test_importacoes import XML

LAN = "192.168.0.10"


class Casa:
    """Um computador com a aplicação e, se preciso, um celular."""

    def __init__(self, pasta):
        self.dados = pasta / "dados"
        self.banco = self.dados / "violino.db"
        self.app = criar_app(self.banco, frontend=pasta / "x", ip_lan=LAN)
        self.api = TestClient(self.app, base_url="http://localhost:8000", client=("127.0.0.1", 1))

    def celular(self):
        c = TestClient(self.app, base_url=f"http://{LAN}:8000", client=("192.168.0.20", 1))
        c.post("/api/acesso", json={"pin": self.pin()})
        return c

    def pin(self):
        return self.api.get("/api/acesso").json()["pin"]

    def titulos(self):
        return [p["titulo"] for p in self.api.get("/api/partituras").json()]

    def importar(self, titulo):
        job = self.api.post("/api/importacoes").json()["id"]
        self.api.put(f"/api/importacoes/{job}/paginas/0?nome=a.xml", content=XML.encode())
        self.api.post(f"/api/importacoes/{job}/iniciar")
        p = self.api.get("/api/partituras").json()[0]["id"]
        c = self.api.get(f"/api/partituras/{p}").json()
        novo = {k: c[k] for k in ("compositor", "andamentos", "compassos")} | {"titulo": titulo}
        r = self.api.post(f"/api/importacoes/{job}/partitura", json=novo)
        assert r.status_code == 201, r.text
        return r.json()["id"], job

    def baixar(self):
        r = self.api.get("/api/copia")
        assert r.status_code == 200, r.text
        return r.content

    def restaurar(self, dados):
        return self.api.post("/api/copia", content=dados)


@pytest.fixture
def casa(tmp_path):
    return Casa(tmp_path / "a")


def trocar(dados, **arquivos):
    """Refaz o .zip com arquivos trocados; None remove."""
    trocas = {k.replace("__", "."): v for k, v in arquivos.items()}
    s = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(dados)) as a, zipfile.ZipFile(s, "w") as b:
        for i in a.namelist():
            if i not in trocas:
                b.writestr(i, a.read(i))
        for nome, v in trocas.items():
            if v is not None:
                b.writestr(nome, v)
    return s.getvalue()


def test_restaura_tudo_em_outro_computador(casa, tmp_path):
    p, job = casa.importar("Minha música")
    casa.api.put(f"/api/partituras/{p}/tom", json={"quintas": 2})
    casa.api.put("/api/sessoes/" + "a" * 32, json={
        "partitura": p, "segundos": 90, "velocidade": 80, "modo": "passo", "trecho": None, "compasso": 2})
    dados = casa.baixar()

    outra = Casa(tmp_path / "b")
    pin, celular = outra.pin(), outra.celular()
    r = outra.restaurar(dados)
    assert r.status_code == 200 and r.json()["musicas"] == 2, r.text
    assert outra.api.get(f"/api/partituras/{p}").json() == casa.api.get(f"/api/partituras/{p}").json()
    assert outra.api.get("/api/partituras").json() == casa.api.get("/api/partituras").json()
    assert outra.api.get("/api/sessoes").json() == casa.api.get("/api/sessoes").json()
    original = f"importacoes/{job}/pagina_0/original"
    assert (outra.dados / original).read_bytes() == XML.encode()
    # O acesso é do computador: o PIN dele e os celulares liberados continuam.
    assert outra.pin() == pin and celular.get("/api/partituras").status_code == 200
    # Nada de temporário sobra, e a aplicação continua gravando.
    assert not list(outra.dados.glob("restauracao-*"))
    assert outra.importar("Depois")[1] > job


def test_copia_nao_leva_pin_nem_aparelhos(casa):
    casa.celular()
    with zipfile.ZipFile(io.BytesIO(casa.baixar())) as z:
        banco = z.read("violino.db")
    con = sqlite3.connect(":memory:")
    con.deserialize(banco)
    assert con.execute("SELECT count(*) FROM access_session").fetchone()[0] == 0
    assert con.execute("SELECT count(*) FROM setting WHERE key = 'pin'").fetchone()[0] == 0


def test_guarda_o_estado_anterior(casa):
    vazia = casa.baixar()
    _, job = casa.importar("Importante")
    r = casa.restaurar(vazia)
    assert casa.titulos() == ["Primeiros Passos"]
    assert not (casa.dados / "importacoes" / str(job)).exists()
    anterior = casa.dados / r.json()["anterior"]
    assert casa.restaurar(anterior.read_bytes()).status_code == 200
    assert "Importante" in casa.titulos()
    assert (casa.dados / "importacoes" / str(job) / "pagina_0" / "original").exists()
    for _ in range(copia.COPIAS_AUTOMATICAS + 1):
        casa.restaurar(vazia)
    assert len(list((casa.dados / "copias").glob("*.zip"))) == copia.COPIAS_AUTOMATICAS


def test_recusa_arquivos_ruins_sem_mudar_nada(casa):
    casa.importar("Fica")
    dados = casa.baixar()
    outro = sqlite3.connect(":memory:")
    outro.executescript("CREATE TABLE x (a); PRAGMA user_version = 3;")
    nova = sqlite3.connect(":memory:")
    with zipfile.ZipFile(io.BytesIO(dados)) as z:
        nova.deserialize(z.read("violino.db"))
    gatilho = sqlite3.connect(":memory:")
    gatilho.deserialize(nova.serialize())
    gatilho.execute("CREATE TRIGGER t AFTER INSERT ON score BEGIN DELETE FROM score; END")
    gatilho.commit()
    nova.execute("PRAGMA user_version = 999")
    ruins = [
        b"", b"isto nao e zip", dados[: len(dados) // 2],
        trocar(dados, manifesto__json=None), trocar(dados, manifesto__json=b"[]"),
        trocar(dados, manifesto__json=json.dumps({"aplicacao": "aprendendo-violino", "formato": 2})),
        trocar(dados, violino__db=None), trocar(dados, violino__db=b"lixo" * 5000),
        trocar(dados, violino__db=outro.serialize()), trocar(dados, violino__db=nova.serialize()),
        trocar(dados, violino__db=gatilho.serialize()),
    ]
    for k, ruim in enumerate(ruins):
        r = casa.restaurar(ruim)
        assert r.status_code == 422, (k, r.text)
        assert len(casa.titulos()) == 2, k
    assert not (casa.dados / "copias").exists()


def test_nome_malicioso_nao_sai_da_pasta(casa, tmp_path):
    ruim = trocar(casa.baixar(), **{"../../fora": b"x", "importacoes/1/pagina_0/../../../fora": b"x",
                                    "importacoes/1/pagina_0/virus.exe": b"x"})
    assert casa.restaurar(ruim).status_code == 200
    nomes = [a.name for a in tmp_path.rglob("*")]
    assert "fora" not in nomes and "virus.exe" not in nomes


def test_falha_no_meio_devolve_os_arquivos(casa, monkeypatch):
    _, job = casa.importar("Fica")
    dados = casa.baixar()
    casa.importar("Fica também")
    real, vezes = copia.conectar, []

    def falhar(caminho):
        vezes.append(caminho)
        # A terceira conexão é a que grava no banco em uso.
        if caminho == casa.banco and vezes.count(casa.banco) == 3:
            raise sqlite3.OperationalError("disk I/O error")
        return real(caminho)

    monkeypatch.setattr(copia, "conectar", falhar)
    assert casa.restaurar(dados).status_code == 503
    assert len(casa.titulos()) == 3
    assert (casa.dados / "importacoes" / str(job + 1) / "pagina_0" / "original").exists()


def test_espera_a_leitura_de_fotos(casa):
    dados = casa.baixar()
    con = sqlite3.connect(casa.banco)
    con.execute("INSERT INTO import_job (status) VALUES ('processando')")
    con.commit()
    assert casa.restaurar(dados).status_code == 409
    # Uma cópia feita durante a leitura volta como falha, que se pode repetir.
    durante = casa.baixar()
    con.execute("DELETE FROM import_job")
    con.commit()
    con.close()
    assert casa.restaurar(durante).status_code == 200
    assert casa.api.get("/api/importacoes").json()["itens"][0]["estado"] == "falhou"


def test_so_pelo_computador(casa):
    c = casa.celular()
    assert c.get("/api/copia").status_code == 403
    assert c.post("/api/copia", content=b"x").status_code == 403


def test_excluir_musica_apaga_o_original_e_mantem_o_historico(casa):
    p, job = casa.importar("Some")
    casa.api.put("/api/sessoes/" + "b" * 32, json={
        "partitura": p, "segundos": 30, "velocidade": 100, "modo": "continuo", "trecho": None, "compasso": 1})
    assert casa.celular().delete(f"/api/partituras/{p}").status_code == 204
    assert casa.titulos() == ["Primeiros Passos"]
    assert not (casa.dados / "importacoes" / str(job)).exists()
    s = casa.api.get("/api/sessoes").json()["sessoes"][0]
    assert (s["titulo"], s["partitura"], s["segundos"]) == ("Some", None, 30)
    assert casa.api.delete(f"/api/partituras/{p}").status_code == 404
