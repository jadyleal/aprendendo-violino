import io
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import metodo
from app.exemplo import TITULO
from app.main import criar_app

LICAO = "/api/metodo/licoes/v1-brilha"


def pdf(paginas):
    # Página clara com faixa preta dos lados e a metade de baixo cinza.
    folha = Image.new("L", (100, 140), 0)
    folha.paste(255, (20, 0, 80, 70))
    folha.paste(180, (20, 70, 80, 140))
    saida = io.BytesIO()
    folha.save(saida, "PDF", save_all=True, append_images=[folha] * (paginas - 1))
    return saida.getvalue()


LIVRO = pdf(metodo.PAGINAS_DO_LIVRO)


@pytest.fixture
def banco(tmp_path):
    return tmp_path / "t.db"


def abrir(banco, ip="127.0.0.1", nome="localhost", leitor=lambda dados, pasta: ["<x/>"]):
    app = criar_app(banco, frontend=banco.parent / "x", ip_lan="192.168.0.10", reconhecedor=leitor)
    return TestClient(app, base_url=f"http://{nome}:8000", client=(ip, 1))


def exemplo(api):
    """Conteúdo de uma música válida, sem os campos de quem já foi salva."""
    p = next(x for x in api.get("/api/partituras").json() if x["titulo"] == TITULO)
    c = api.get(f"/api/partituras/{p['id']}").json()
    return {k: c[k] for k in ("titulo", "compositor", "andamentos", "compassos")}


def resultado(api, partitura, certas, julgadas=26, velocidade=100, total=26):
    r = api.post(f"/api/partituras/{partitura}/resultado",
                 json={"certas": certas, "julgadas": julgadas, "total": total, "velocidade": velocidade})
    assert r.status_code == 200, r.text
    return r.json()


def test_livro_guarda_mostra_e_recorta(banco):
    api = abrir(banco)
    assert api.get("/api/metodo").json() == {"livro": False, "licoes": []}
    assert api.get("/api/metodo/paginas/1").status_code == 404
    assert api.put("/api/metodo/livro", content=b"nada").status_code == 422
    r = api.put("/api/metodo/livro", content=pdf(3))
    assert r.status_code == 422 and "3" in r.json()["detail"]
    assert api.get("/api/metodo").json()["livro"] is False
    assert api.put("/api/metodo/livro", content=LIVRO).status_code == 204
    assert api.get("/api/metodo").json()["livro"] is True
    # Só o livro sobra na pasta: nenhum envio pela metade.
    assert [a.name for a in (banco.parent / "metodo").iterdir()] == ["livro.pdf"]

    r = api.get("/api/metodo/paginas/285")
    assert r.headers["content-type"] == "image/jpeg"
    inteira = Image.open(io.BytesIO(r.content)).convert("L")
    assert inteira.width == pytest.approx(metodo.LARGURA_TELA * 0.6, abs=30)  # sem as faixas
    assert inteira.getpixel((5, 50)) > 200
    baixo = Image.open(io.BytesIO(api.get("/api/metodo/paginas/2?de=0.55").content)).convert("L")
    assert baixo.height == pytest.approx(inteira.height * 0.45, abs=3)
    assert baixo.getpixel((100, 100)) == pytest.approx(180, abs=8)
    for ruim in ("0", "286", "1?de=0.5&ate=0.4", "1?de=nan", "1?ate=2"):
        assert api.get(f"/api/metodo/paginas/{ruim}").status_code == 422, ruim


def test_celular_precisa_de_pin_e_nao_troca_o_livro(banco):
    fora = abrir(banco, "192.168.0.20", "192.168.0.10")
    assert fora.get("/api/metodo").status_code == 401
    pin = abrir(banco).get("/api/acesso").json()["pin"]
    fora.post("/api/acesso", json={"pin": pin})
    assert fora.get("/api/metodo").status_code == 200
    assert fora.put("/api/metodo/livro", content=LIVRO).status_code == 403


def test_marcar_e_desmarcar(banco):
    api = abrir(banco)
    assert api.put(LICAO, json={"pronta": True}).json()["pronta"] == "marcada"
    assert abrir(banco).get("/api/metodo").json()["licoes"][0]["id"] == "v1-brilha"
    assert api.put(LICAO, json={"pronta": False}).json()["pronta"] is None
    for ruim in ("v11-x", "v0-x", "v1-X", "brilha", "v1-"):
        assert api.put(f"/api/metodo/licoes/{ruim}", json={"pronta": True}).status_code == 422


def test_musica_da_licao_e_uma_so_e_volta_se_for_excluida(banco):
    api = abrir(banco)
    c = exemplo(api)
    p = api.post(f"{LICAO}/musica", json=c).json()["partitura"]
    assert api.post(f"{LICAO}/musica", json=c).json()["partitura"] == p
    assert len(api.get("/api/partituras").json()) == 2
    api.put("/api/sessoes/" + "a" * 32, json={
        "partitura": p, "segundos": 90, "velocidade": 100, "modo": "continuo", "trecho": None, "compasso": None})
    assert api.get("/api/metodo").json()["licoes"][0]["segundos_treinados"] == 90
    resultado(api, p, 26)
    api.delete(f"/api/partituras/{p}")
    licao = api.get("/api/metodo").json()["licoes"][0]
    assert (licao["partitura"], licao["pronta"], licao["estrelas"]) == (None, "medida", 3)
    assert api.post(f"{LICAO}/musica", json=c).json()["partitura"] is not None


def test_estrelas_vem_so_do_que_foi_medido(banco):
    api = abrir(banco)
    p = api.post(f"{LICAO}/musica", json=exemplo(api)).json()["partitura"]
    assert resultado(api, 1, 26) is None  # a música de exemplo não é de lição nenhuma
    # Um trecho não vale pela música inteira.
    assert resultado(api, p, 20, julgadas=20)["percentual"] is None
    r = resultado(api, p, 20)  # 76%
    assert (r["pronta"], r["estrelas"], r["percentual"]) == (None, 0, 76)
    r = resultado(api, p, 21, velocidade=75)  # 80%
    assert (r["pronta"], r["estrelas"]) == ("medida", 1)
    assert resultado(api, p, 26, velocidade=70)["estrelas"] == 1  # devagar demais
    assert resultado(api, p, 21)["estrelas"] == 2
    assert resultado(api, p, 25)["estrelas"] == 3
    r = resultado(api, p, 5)  # piorar não tira nada
    assert (r["estrelas"], r["percentual"], r["pronta"]) == (3, 96, "medida")
    assert api.put(LICAO, json={"pronta": False}).json()["pronta"] == "medida"
    assert api.post(f"/api/partituras/{p}/resultado",
                    json={"certas": 9, "julgadas": 8, "total": 26, "velocidade": 100}).status_code == 422


def test_marcada_vira_medida_e_outro_tom_nao_conta(banco):
    api = abrir(banco)
    p = api.post(f"{LICAO}/musica", json=exemplo(api)).json()["partitura"]
    api.put(LICAO, json={"pronta": True})
    api.put(f"/api/partituras/{p}/tom", json={"quintas": 0})
    assert resultado(api, p, 26)["pronta"] == "marcada"
    api.put(f"/api/partituras/{p}/tom", json={"quintas": None})
    assert resultado(api, p, 26)["pronta"] == "medida"


def test_importar_do_livro_ate_virar_musica(banco):
    lidas = []
    api = abrir(banco, leitor=lambda dados, pasta: lidas.append(Image.open(io.BytesIO(dados)).size) or ["<x/>"])
    pedido = {"nome": "Minueto", "paginas": [{"pagina": 20}, {"pagina": 21, "ate": 0.5}]}
    assert api.post(f"{LICAO}/importar", json=pedido).status_code == 404  # sem livro
    api.put("/api/metodo/livro", content=LIVRO)
    r = api.post(f"{LICAO}/importar", json=pedido)
    assert r.status_code == 202
    job = r.json()["importacao"]
    assert api.post(f"{LICAO}/importar", json=pedido).json()["importacao"] == job
    for _ in range(100):
        if api.get(f"/api/importacoes/{job}").json()["estado"] == "pronta":
            break
        time.sleep(0.05)
    assert [h for _, h in lidas] == [metodo.ALTURA_LEITURA, metodo.ALTURA_LEITURA // 2]
    p = api.post(f"/api/importacoes/{job}/partitura", json=exemplo(api)).json()["id"]
    licao = api.get("/api/metodo").json()["licoes"][0]
    assert (licao["partitura"], licao["importacao"]) == (p, None)
    assert resultado(api, p, 26)["estrelas"] == 3
    # Pedaço pequeno vai colado na folha seguinte.
    lidas.clear()
    r = api.post("/api/metodo/licoes/v1-outra/importar",
                 json={"nome": "X", "paginas": [{"pagina": 14, "de": 0.7, "ate": 0.8}, {"pagina": 15, "ate": 0.5}]})
    for _ in range(100):
        if api.get(f"/api/importacoes/{r.json()['importacao']}").json()["estado"] == "pronta":
            break
        time.sleep(0.05)
    assert [h for _, h in lidas] == [round(metodo.ALTURA_LEITURA * 0.6)]
    # Excluir a música leva o original; a lição pode importar de novo.
    api.delete(f"/api/partituras/{p}")
    assert next(x for x in api.get("/api/metodo").json()["licoes"] if x["partitura"] is None and x["id"] != "v1-outra")["importacao"] is None
    assert api.post(f"{LICAO}/importar", json=pedido).json()["importacao"] not in (None, job)
