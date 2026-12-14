# Private, opt-in artwork checkout only. This never publishes or calls a model API.
[CmdletBinding()]
param (
    [Parameter(Mandatory=$true)][string]$AuthorBundle,
    [Parameter(Mandatory=$true)][string]$CubismDirectory,
    [Parameter(Mandatory=$true)][string]$CubismArchive,
    [Parameter(Mandatory=$true)][string]$PrivateEvidenceDirectory
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$src = (Resolve-Path -LiteralPath $AuthorBundle).Path
$sdk = (Resolve-Path -LiteralPath $CubismDirectory).Path
$archive = (Resolve-Path -LiteralPath $CubismArchive).Path
$evidence = [IO.Path]::GetFullPath($PrivateEvidenceDirectory)
function Assert-PrivatePath([string]$value) {
    if ($value.TrimEnd('\','/') -eq $root -or $value.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Keep SDK, private author source and evidence outside the repository.'
    }
}
foreach ($p in @($src,$sdk,$archive,$evidence)) { Assert-PrivatePath $p }
if (Test-Path -LiteralPath $evidence) { throw 'Choose a fresh directory for private evidence and the extracted ZIP.' }
function Do-Step([scriptblock]$run) { & $run; if ($LASTEXITCODE -ne 0) { throw "Build or test exited $LASTEXITCODE" } }
Push-Location $root
try {
    Do-Step { git lfs pull '--include=assets/life3d/**,assets/game-content/**' }
    Do-Step { npm.cmd ci }
    Do-Step { npm.cmd --prefix desktop ci }
    Do-Step { node desktop/stage.mjs --g1-input $src --g1-sdk $sdk --g1-archive $archive }
    Push-Location $PSScriptRoot
    try {
        Do-Step { & .\node_modules\.bin\electron-builder.cmd --config builder.cjs --win zip --x64 --publish never }
    } finally { Pop-Location }
    $version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version
    $zip = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "release/Shoujo-Author-PRIVATE-$version-x64.zip")).Path
    New-Item -ItemType Directory -Path $evidence | Out-Null
    Copy-Item -LiteralPath $zip -Destination $evidence
    $extracted = Join-Path $evidence 'extracted-private'
    Expand-Archive -LiteralPath $zip -DestinationPath $extracted
    # Do not guess the non-ASCII file name via a system-codepage script.
    $candidates = @(Get-ChildItem -LiteralPath $extracted -Filter '*.exe' -File | Where-Object {
        $_.Name -notmatch 'crashpad|elevate|setup|uninstall' -and (Test-Path -LiteralPath (Join-Path $_.DirectoryName 'resources/app.asar'))
    })
    if ($candidates.Count -ne 1) { throw 'Expected precisely one actual game executable at ZIP root.' }
    $exe = $candidates[0].FullName
    $assets = Join-Path $candidates[0].DirectoryName 'resources'
    $pins = @($zip,$exe,(Join-Path $assets 'app.asar'),(Join-Path $assets 'g1-author-assets/manifest.json')) |
        ForEach-Object { [pscustomobject]@{file=(Split-Path -Leaf $_);bytes=(Get-Item -LiteralPath $_).Length;sha256=(Get-FileHash -Algorithm SHA256 -LiteralPath $_).Hash.ToLowerInvariant()} }
    $pins | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $evidence 'package-sha256.json')
    Do-Step { node tools/presentation/verify-packaged-author.mjs --exe $exe --out (Join-Path $evidence 'normal-game-unchanged') --game-default }
    Do-Step { node tools/presentation/verify-packaged-author.mjs --exe $exe --out (Join-Path $evidence 'native-windows') }
    Do-Step { node tools/presentation/verify-packaged-author.mjs --exe $exe --out (Join-Path $evidence 'native-playable') --player primary }
    if (@((Get-Content -Raw -LiteralPath $src -Encoding UTF8 | ConvertFrom-Json).playerScenes).Count -gt 1) {
        Do-Step { node tools/presentation/verify-packaged-author.mjs --exe $exe --out (Join-Path $evidence 'native-playable-alternate') --player alternate }
    }
    Write-Output "Private Windows ZIP and native evidence: $evidence"
} finally { Pop-Location }
