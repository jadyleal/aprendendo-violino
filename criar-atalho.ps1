# Cria na area de trabalho um atalho para abrir o Aprendendo Violino.
param([string]$Pasta = [Environment]::GetFolderPath('Desktop'))
$ErrorActionPreference = 'Stop'
$atalho = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Pasta 'Aprendendo Violino.lnk'))
$atalho.TargetPath = Join-Path $PSScriptRoot 'iniciar.cmd'
$atalho.WorkingDirectory = $PSScriptRoot
$atalho.IconLocation = Join-Path $PSScriptRoot 'icone.ico'
$atalho.WindowStyle = 7
$atalho.Save()
Write-Host 'Atalho criado na area de trabalho. Se mudar a pasta do projeto de lugar, crie de novo.'
