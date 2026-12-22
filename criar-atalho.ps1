# Cria na area de trabalho o icone que abre o Aprendendo Violino em janela propria.
param([string]$Pasta = [Environment]::GetFolderPath('Desktop'))
$ErrorActionPreference = 'Stop'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'iniciar.ps1') -SoPreparar
if ($LASTEXITCODE -ne 0) { exit 1 }
$backend = Join-Path $PSScriptRoot 'backend'
$atalho = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Pasta 'Aprendendo Violino.lnk'))
# pythonw nao abre console.
$atalho.TargetPath = Join-Path $backend '.venv\Scripts\pythonw.exe'
$atalho.Arguments = '-m app.janela'
$atalho.WorkingDirectory = $backend
$atalho.IconLocation = Join-Path $PSScriptRoot 'icone.ico'
$atalho.WindowStyle = 1
$atalho.Save()
Write-Host 'Icone criado na area de trabalho. Se mudar a pasta do projeto de lugar, crie de novo.'
