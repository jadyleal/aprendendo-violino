# Executa todas as verificacoes em paralelo.
$env:Path += ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$tarefas = @(
    Start-Job -Name 'Backend' -ArgumentList $backend { param($p) [Console]::OutputEncoding = [Text.Encoding]::UTF8; Set-Location $p; & .\.venv\Scripts\python.exe -m pytest -q; "SAIDA=$LASTEXITCODE" }
    Start-Job -Name 'Interface' -ArgumentList $frontend { param($p) [Console]::OutputEncoding = [Text.Encoding]::UTF8; Set-Location $p; npm.cmd test; "SAIDA=$LASTEXITCODE" }
    Start-Job -Name 'Tipos' -ArgumentList $frontend { param($p) [Console]::OutputEncoding = [Text.Encoding]::UTF8; Set-Location $p; npm.cmd run typecheck; "SAIDA=$LASTEXITCODE" }
)
$falhas = 0
foreach ($t in $tarefas) {
    $saida = Receive-Job $t -Wait -ErrorAction SilentlyContinue
    Write-Output "=== $($t.Name)"
    Write-Output $saida
    if ($saida -notcontains 'SAIDA=0') { $falhas++ }
    Remove-Job $t
}
if ($falhas) { Write-Output "$falhas verificacao(oes) falharam."; exit 1 }
Write-Output 'Tudo passou.'
