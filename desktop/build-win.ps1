# From a source checkout; Windows PowerShell 5.1+ or pwsh.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function Do-Step([scriptblock] $run) { & $run; if ($LASTEXITCODE -ne 0) { throw "Build step exited $LASTEXITCODE" } }
Do-Step { git lfs install --local }
Do-Step { git lfs pull '--include=assets/life3d/**,assets/game-content/**' }
Do-Step { npm.cmd ci }
Do-Step { npm.cmd --prefix desktop ci }
Do-Step { npm.cmd --prefix desktop run package:win }
Write-Output 'Windows packages: desktop/release/'
