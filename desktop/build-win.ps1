# From a source checkout; Windows PowerShell 5.1+ or pwsh.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function Do-Step([scriptblock] $run) { & $run; if ($LASTEXITCODE -ne 0) { throw "Build step exited $LASTEXITCODE" } }
Do-Step { node desktop/storage.mjs --before-install }
foreach ($modules in 'node_modules','desktop/node_modules') {
  if ((Test-Path -LiteralPath $modules) -and ((Get-Item -LiteralPath $modules -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw "Refusing npm ci on a shared directory: $modules. For ready dependencies use npm run desktop:win."
  }
}
Do-Step { git lfs install --local }
Do-Step { git lfs pull '--include=assets/life3d/**,assets/game-content/**' }
Do-Step { npm.cmd ci }
Do-Step { npm.cmd --prefix desktop ci }
Do-Step { npm.cmd --prefix desktop run package:win }
Write-Output 'Windows packages: desktop/release/'
