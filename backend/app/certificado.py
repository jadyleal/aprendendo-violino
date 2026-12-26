"""Certificado do endereço seguro (https) na rede de casa.

O navegador do celular só libera o microfone em https. O certificado é feito aqui, sem nenhum serviço
externo, e só vale para o endereço deste computador. Não é uma autoridade: não serve para outros sites.
"""

import ipaddress
import os
import ssl
from datetime import UTC, datetime, timedelta
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

VALIDADE = timedelta(days=5 * 365)
#: Trocar o certificado faz o celular avisar de novo: só perto do fim.
RENOVAR_ANTES = timedelta(days=30)


def _serve(arquivo: Path, ip: str) -> bool:
    try:
        dados = arquivo.read_bytes()
        cert = x509.load_pem_x509_certificate(dados)
        chave = serialization.load_pem_private_key(dados, password=None)
        nomes = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    except (OSError, ValueError, TypeError, x509.ExtensionNotFound):
        return False
    return (
        ipaddress.ip_address(ip) in nomes.get_values_for_type(x509.IPAddress)
        and cert.public_key() == chave.public_key()
        and cert.not_valid_before_utc <= datetime.now(UTC)
        and cert.not_valid_after_utc - RENOVAR_ANTES > datetime.now(UTC)
    )


def _criar(arquivo: Path, ip: str) -> None:
    chave = ec.generate_private_key(ec.SECP256R1())
    nome = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Aprendendo Violino")])
    agora = datetime.now(UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(nome).issuer_name(nome).public_key(chave.public_key())
        .serial_number(x509.random_serial_number())
        # Um dia de folga: o relógio do celular pode estar um pouco atrasado.
        .not_valid_before(agora - timedelta(days=1)).not_valid_after(agora + VALIDADE)
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(ip))]), False)
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), True)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), False)
        .sign(chave, hashes.SHA256())
    )
    arquivo.parent.mkdir(parents=True, exist_ok=True)
    provisorio = arquivo.with_suffix(".tmp")
    provisorio.write_bytes(
        chave.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption())
        + cert.public_bytes(serialization.Encoding.PEM))
    os.replace(provisorio, arquivo)


def contexto_seguro(pasta: Path, ip: str) -> ssl.SSLContext:
    """O mesmo certificado enquanto o endereço for o mesmo; cada endereço tem o seu."""
    arquivo = pasta / f"{ip}.pem"
    if not _serve(arquivo, ip):
        _criar(arquivo, ip)
    contexto = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    contexto.minimum_version = ssl.TLSVersion.TLSv1_2
    contexto.load_cert_chain(arquivo)
    return contexto
