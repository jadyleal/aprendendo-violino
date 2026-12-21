# Execute como administrador, uma vez, para o celular conseguir acessar.
# Libera apenas o Python deste projeto, apenas na porta usada e apenas para a rede local.
#Requires -RunAsAdministrator
param([int]$Porta = 8000, [switch]$Remover)
$ErrorActionPreference = 'Stop'
$nome = 'Aprendendo Violino (rede local)'
Get-NetFirewallRule -DisplayName $nome -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if ($Remover) { Write-Host 'Regra removida.'; exit 0 }

# No Windows, quem abre a porta e o Python base, nao o atalho do .venv.
$python = & (Join-Path $PSScriptRoot 'backend\.venv\Scripts\python.exe') -c 'import sys; print(sys._base_executable)'
if (-not $python) { throw 'Execute iniciar.cmd antes.' }
New-NetFirewallRule -DisplayName $nome -Direction Inbound -Action Allow -Protocol TCP `
    -LocalPort $Porta -RemoteAddress LocalSubnet -Program $python -Profile Any | Out-Null
Write-Host "Pronto: porta $Porta liberada para a rede local."
