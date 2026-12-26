import asyncio
import contextlib
import http.client
import socket
import ssl
import threading
import time

import pytest
import uvicorn

from app import acesso
from app.__main__ import Servidor, abrir_porta
from app.certificado import contexto_seguro
from app.db import conectar
from app.main import criar_app

# O computador inteiro é 127.x: outro endereço da faixa faz o papel da rede.
IP = "127.0.0.2"


@pytest.fixture
def servidor(tmp_path, monkeypatch):
    monkeypatch.setattr(acesso, "eh_local", lambda ip: ip == "127.0.0.1")
    banco = tmp_path / "t.db"
    app = criar_app(banco, frontend=tmp_path / "x", ip_lan=IP, seguro=True)
    local, rede = abrir_porta("127.0.0.1", 0), abrir_porta(IP, 0)
    s = Servidor(uvicorn.Config(app, log_level="warning", proxy_headers=False, timeout_graceful_shutdown=2),
                 None, (rede, contexto_seguro(tmp_path / "cert", IP)))
    s.porta = rede.getsockname()[1]
    with conectar(banco) as con:
        s.pin = acesso.obter_pin(con)
    t = threading.Thread(target=lambda: asyncio.run(s.serve([local])))
    s.capture_signals = lambda: contextlib.nullcontext()
    t.start()
    limite = time.monotonic() + 10
    while not s.started and time.monotonic() < limite:
        time.sleep(0.02)
    yield s
    s.should_exit = True
    t.join(10)
    assert not t.is_alive()


def confiar(tmp_path):
    """Como um celular que aceitou este certificado, e só ele."""
    return ssl.create_default_context(cafile=str(tmp_path / "cert" / f"{IP}.pem"))


def pedir(con, metodo, caminho, corpo=None, **cabecalhos):
    con.request(metodo, caminho, corpo, {"Content-Type": "application/json", **cabecalhos})
    r = con.getresponse()
    return r.status, r.read().decode(), r


def test_http_e_https_na_mesma_porta_pedem_pin(servidor, tmp_path):
    comum = http.client.HTTPConnection(IP, servidor.porta, timeout=5, source_address=(IP, 0))
    seguro = http.client.HTTPSConnection(IP, servidor.porta, timeout=5, context=confiar(tmp_path), source_address=(IP, 0))
    for con in (comum, seguro):
        assert pedir(con, "GET", "/api/partituras")[0] == 401
        status, corpo, _ = pedir(con, "GET", "/api/acesso")
        assert status == 200 and '"seguro":true' in corpo and '"pin":null' in corpo
    status, _, r = pedir(seguro, "POST", "/api/acesso", f'{{"pin":"{servidor.pin}"}}',
                         Origin=f"https://{IP}:{servidor.porta}")
    assert status == 200
    cookie = r.getheader("set-cookie").split(";")[0]
    assert pedir(seguro, "GET", "/api/partituras", Cookie=cookie)[0] == 200
    # A mesma entrada vale nos dois jeitos.
    assert pedir(comum, "GET", "/api/partituras", Cookie=cookie)[0] == 200


def test_conexao_calada_ou_estragada_nao_trava_as_outras(servidor, tmp_path):
    caladas = [socket.create_connection((IP, servidor.porta), timeout=5) for _ in range(20)]
    with socket.create_connection((IP, servidor.porta), timeout=5) as s:
        s.sendall(b"\x16lixo que nao e tls")
        s.settimeout(5)
        try:
            while s.recv(100):
                pass
        except ConnectionError:
            pass
    inicio = time.monotonic()
    con = http.client.HTTPSConnection(IP, servidor.porta, timeout=5, context=confiar(tmp_path), source_address=(IP, 0))
    assert pedir(con, "GET", "/api/saude")[0] == 200
    assert time.monotonic() - inicio < 2
    # Quem demorou a falar ainda é atendido.
    caladas[0].sendall(f"GET /api/saude HTTP/1.1\r\nHost: {IP}\r\nConnection: close\r\n\r\n".encode())
    assert caladas[0].recv(100).startswith(b"HTTP/1.1 200")
    for s in caladas:
        s.close()


def test_certificado_se_mantem_e_so_vale_para_o_endereco(tmp_path):
    contexto_seguro(tmp_path, "192.168.0.10")
    arquivo = tmp_path / "192.168.0.10.pem"
    antes = arquivo.read_bytes()
    contexto_seguro(tmp_path, "192.168.0.10")
    assert arquivo.read_bytes() == antes
    contexto_seguro(tmp_path, "192.168.0.11")
    assert arquivo.read_bytes() == antes
    (tmp_path / "192.168.0.11.pem").write_bytes(antes)  # De outro endereço: refaz.
    contexto_seguro(tmp_path, "192.168.0.11")
    assert (tmp_path / "192.168.0.11.pem").read_bytes() != antes
    arquivo.write_text("estragado")
    contexto_seguro(tmp_path, "192.168.0.10")
    assert arquivo.read_bytes().count(b"BEGIN") == 2


def test_outro_endereco_nao_e_aceito_com_este_certificado(servidor, tmp_path):
    ctx = confiar(tmp_path)
    with socket.create_connection((IP, servidor.porta), timeout=5) as s, pytest.raises(ssl.SSLCertVerificationError):
        ctx.wrap_socket(s, server_hostname="banco.example")
