# Baixa o Audiveris (AGPL) e os dados de texto do Tesseract (Apache 2.0) para ferramentas\.
# Nada e instalado no Windows: apagar a pasta desfaz tudo.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$pasta = Join-Path $PSScriptRoot 'ferramentas'
$programa = Join-Path $pasta 'audiveris\Audiveris\Audiveris.exe'
$dados = Join-Path $pasta 'tessdata'
$baixados = Join-Path $pasta 'baixados'

function Get-Conferido([string]$Url, [string]$Destino, [string]$Sha256) {
    if ((Test-Path $Destino) -and (Get-FileHash $Destino).Hash -eq $Sha256) { return }
    $parcial = "$Destino.parcial"
    Invoke-WebRequest $Url -OutFile $parcial -UseBasicParsing
    if ((Get-FileHash $parcial).Hash -ne $Sha256) {
        Remove-Item $parcial
        throw "O arquivo baixado nao confere com o original: $Url"
    }
    Move-Item $parcial $Destino -Force
}

New-Item -ItemType Directory -Force $dados, $baixados | Out-Null
Write-Host 'Baixando os dados de leitura de texto (cerca de 40 MB)...'
$origem = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata/4.1.0'
Get-Conferido "$origem/eng.traineddata" (Join-Path $dados 'eng.traineddata') 'DAA0C97D651C19FBA3B25E81317CD697E9908C8208090C94C3905381C23FC047'
Get-Conferido "$origem/por.traineddata" (Join-Path $dados 'por.traineddata') '016C6A371BB1E4C48FE521908CF3BA3D751FADE0AB846AD5D4086B563F5C528C'

if (Test-Path $programa) {
    Write-Host 'O Audiveris ja esta na pasta.'
} else {
    Write-Host 'Baixando o Audiveris (cerca de 85 MB)...'
    $msi = Join-Path $baixados 'Audiveris-5.11.0.msi'
    Get-Conferido 'https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-windowsConsole-x86_64.msi' $msi '5F1B4E96A12C53C7DA426814B76E599363C4181E291855996E0A6878DDA95F71'
    Write-Host 'Extraindo...'
    $destino = Join-Path $pasta 'audiveris'
    $p = Start-Process msiexec -ArgumentList "/a `"$msi`" /qn TARGETDIR=`"$destino`"" -Wait -PassThru
    if ($p.ExitCode -ne 0 -or -not (Test-Path $programa)) { throw "Falha ao extrair o Audiveris (codigo $($p.ExitCode))." }
    Remove-Item $msi
}
Write-Host 'Pronto. O reconhecimento de fotos esta disponivel.'
