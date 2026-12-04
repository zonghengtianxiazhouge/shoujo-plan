import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
test("Windows PowerShell parses every authored desktop .ps1 before packaging or running UI automation",{skip:process.platform!=="win32"},()=>{
  const dir=fileURLToPath(new URL("../",import.meta.url));
  const code="$ErrorActionPreference='Stop';$files=@(Get-ChildItem -LiteralPath $env:G0_PS_ROOT -Filter '*.ps1' -File)+@(Get-ChildItem -LiteralPath (Join-Path $env:G0_PS_ROOT 'verify') -Filter '*.ps1' -File -Recurse);if(!$files.Count){throw 'Missing scripts'};foreach($f in $files){$tokens=$null;$problems=$null;[System.Management.Automation.Language.Parser]::ParseFile($f.FullName,[ref]$tokens,[ref]$problems)|Out-Null;if($problems.Count){throw ($f.Name+': '+($problems.Message -join '; '))}}";
  const r=spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(code,"utf16le").toString("base64")],{encoding:"utf8",env:{...process.env,G0_PS_ROOT:dir},timeout:30_000});
  assert.equal(r.status,0,r.stderr??r.error?.message);
});
