"""Descobre o endereço do computador na rede local, ignorando VPNs públicas."""

import ipaddress
import os
import socket

_REDES_DOMESTICAS = [
    ipaddress.ip_network(r) for r in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
]


def eh_endereco_domestico(ip: str) -> bool:
    try:
        endereco = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(endereco in rede for rede in _REDES_DOMESTICAS)


def descobrir_ip_lan() -> str | None:
    """IP da interface que tem a rota padrão; VIOLINO_IP_LAN tem prioridade."""
    manual = os.environ.get("VIOLINO_IP_LAN")
    if manual:
        if not eh_endereco_domestico(manual):
            raise ValueError(f"VIOLINO_IP_LAN não é um endereço de rede local: {manual}")
        return manual
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            # UDP: connect() só consulta a tabela de rotas, nada é enviado.
            s.connect(("192.0.2.1", 9))
            ip = s.getsockname()[0]
    except OSError:
        return None
    return ip if eh_endereco_domestico(ip) else None
