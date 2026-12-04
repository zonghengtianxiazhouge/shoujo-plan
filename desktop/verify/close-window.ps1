param([int]$GamePid)
$ErrorActionPreference='Stop'
$p=Get-Process -Id $GamePid
if(!$p.CloseMainWindow()){throw "Window close request was not delivered"}
if(!$p.WaitForExit(23000)){throw "Game did not exit after normal close"}
if($p.ExitCode -ne 0){throw "Game process did not exit cleanly"}
Write-Output 'closed'

