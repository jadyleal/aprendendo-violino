# Prepara o que faltar, compila a interface se mudou e inicia o servidor.
param([int]$Porta = 8000, [switch]$SomenteLocal, [switch]$Abrir, [switch]$SoPreparar)
$ErrorActionPreference = 'Stop'
$env:Path += ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'

function Assert-Sucesso([string]$Etapa) {
    if ($LASTEXITCODE -ne 0) { throw "Falha ao $Etapa." }
}

# Antes de compilar: senao a tela nova conversaria com o servidor antigo.
if (-not $SoPreparar -and (Get-NetTCPConnection -LocalPort $Porta -State Listen -ErrorAction SilentlyContinue)) {
    $nosso = $false
    try { $nosso = (Invoke-RestMethod "http://localhost:$Porta/api/saude" -TimeoutSec 5).estado -eq 'ok' } catch {}
    if ($Abrir -and $nosso) {
        Write-Host 'O Aprendendo Violino ja esta aberto. Abrindo a pagina no navegador.'
        Start-Process "http://localhost:$Porta"
        exit 0
    }
    Write-Host "A porta $Porta ja esta em uso. Provavelmente o Aprendendo Violino esta aberto em outra janela."
    Write-Host 'Feche a outra janela e abra iniciar.cmd de novo.'
    exit 1
}
if (-not (Test-Path $python)) {
    Write-Host 'Preparando o backend (apenas na primeira vez)...'
    $base = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python314\python.exe'
    if (-not (Test-Path $base)) {
        # Sem o Python, o Windows oferece um 'python' falso, que so abre a loja.
        $base = $null
        try { if ((& python --version) -match '^Python 3\.(\d+)' -and [int]$Matches[1] -ge 14) { $base = 'python' } } catch {}
    }
    if (-not $base) {
        Write-Host 'Falta o Python 3.14. Baixe em https://www.python.org/downloads/, instale e abra este arquivo de novo.'
        exit 1
    }
    & $base -m venv (Join-Path $backend '.venv'); Assert-Sucesso 'criar o ambiente Python'
}
# A copia marca o que ja foi instalado; uma versao nova pode pedir bibliotecas novas.
$requisitos = Join-Path $backend 'requirements.txt'
$instalados = Join-Path $backend '.venv\requisitos-instalados.txt'
if (-not (Test-Path $instalados) -or (Get-FileHash $requisitos).Hash -ne (Get-FileHash $instalados).Hash) {
    Write-Host 'Instalando as bibliotecas do backend...'
    & $python -m pip install --disable-pip-version-check -q -r $requisitos
    Assert-Sucesso 'instalar as dependencias do backend'
    Copy-Item $requisitos $instalados
}
if (-not (Test-Path (Join-Path $PSScriptRoot 'ferramentas\audiveris\Audiveris\Audiveris.exe'))) {
    Write-Host 'Para importar fotos, abra instalar-reconhecimento.cmd uma vez.'
}

if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    Write-Host 'Falta o Node.js. Baixe a versao LTS em https://nodejs.org, instale e abra este arquivo de novo.'
    exit 1
}
Push-Location $frontend
try {
    # Como no backend: a copia marca o que ja foi instalado.
    $marca = 'node_modules\trava-instalada.json'
    if (-not (Test-Path $marca) -or (Get-FileHash package-lock.json).Hash -ne (Get-FileHash $marca).Hash) {
        Write-Host 'Instalando as bibliotecas da interface...'
        npm.cmd install --no-save --no-fund --no-audit; Assert-Sucesso 'instalar as dependencias da interface'
        Copy-Item package-lock.json $marca
    }
    $pagina = 'dist\index.html'
    $fontes = @(Get-ChildItem src, public -Recurse -File) + @(Get-Item index.html, vite.config.ts, package-lock.json)
    $maisNova = ($fontes | Measure-Object LastWriteTime -Maximum).Maximum
    if (-not (Test-Path $pagina) -or (Get-Item $pagina).LastWriteTime -lt $maisNova) {
        Write-Host 'Compilando a interface...'
        npm.cmd run build; Assert-Sucesso 'compilar a interface'
    }
} finally { Pop-Location }

if ($SoPreparar) { exit 0 }

$argumentos = @('-m', 'app', '--porta', $Porta)
if ($SomenteLocal) { $argumentos += '--somente-local' }
if ($Abrir) { $argumentos += '--abrir' }
Push-Location $backend
try { & $python @argumentos } finally { Pop-Location }
exit $LASTEXITCODE
