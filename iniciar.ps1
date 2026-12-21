# Prepara o que faltar, compila a interface se mudou e inicia o servidor.
param([int]$Porta = 8000, [switch]$SomenteLocal)
$ErrorActionPreference = 'Stop'
$env:Path += ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'

function Assert-Sucesso([string]$Etapa) {
    if ($LASTEXITCODE -ne 0) { throw "Falha ao $Etapa." }
}

# Antes de compilar: senao a tela nova conversaria com o servidor antigo.
if (Get-NetTCPConnection -LocalPort $Porta -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "A porta $Porta ja esta em uso. Provavelmente o Aprendendo Violino esta aberto em outra janela."
    Write-Host 'Feche a outra janela e abra iniciar.cmd de novo.'
    exit 1
}
if (-not (Test-Path $python)) {
    Write-Host 'Preparando o backend (apenas na primeira vez)...'
    $base = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python314\python.exe'
    if (-not (Test-Path $base)) { $base = 'python' }
    & $base -m venv (Join-Path $backend '.venv'); Assert-Sucesso 'criar o ambiente Python'
    & $python -m pip install --disable-pip-version-check -q -r (Join-Path $backend 'requirements.txt')
    Assert-Sucesso 'instalar as dependencias do backend'
}

Push-Location $frontend
try {
    if (-not (Test-Path 'node_modules')) {
        Write-Host 'Preparando a interface (apenas na primeira vez)...'
        npm.cmd ci --no-fund --no-audit; Assert-Sucesso 'instalar as dependencias da interface'
    }
    $pagina = 'dist\index.html'
    $fontes = @(Get-ChildItem src, public -Recurse -File) + @(Get-Item index.html, vite.config.ts, package-lock.json)
    $maisNova = ($fontes | Measure-Object LastWriteTime -Maximum).Maximum
    if (-not (Test-Path $pagina) -or (Get-Item $pagina).LastWriteTime -lt $maisNova) {
        Write-Host 'Compilando a interface...'
        npm.cmd run build; Assert-Sucesso 'compilar a interface'
    }
} finally { Pop-Location }

$argumentos = @('-m', 'app', '--porta', $Porta)
if ($SomenteLocal) { $argumentos += '--somente-local' }
Push-Location $backend
try { & $python @argumentos } finally { Pop-Location }
exit $LASTEXITCODE
