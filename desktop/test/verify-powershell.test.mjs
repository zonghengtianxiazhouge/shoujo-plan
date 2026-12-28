import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {scratch,temporary} from "../storage.mjs";

const desktop=fileURLToPath(new URL("../",import.meta.url));
function powershell(script,extra={}){
  const command="$ErrorActionPreference='Stop';[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false);\n"+script;
  const result=spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(command,"utf16le").toString("base64")],{
    windowsHide:true,encoding:"utf8",timeout:30000,env:{...process.env,G0_ROOT:desktop,...extra}
  });
  assert.equal(result.status,0,result.error?.message??result.stderr);
  return result.stdout.trim();
}
test("parse every shipped helper and verify the chooser's actual command sequence",{skip:process.platform!=="win32"},()=>{
  const docs=JSON.parse(powershell([
    "$files=@(Get-ChildItem -LiteralPath $env:G0_ROOT -File -Filter '*.ps1')+@(Get-ChildItem -LiteralPath (Join-Path $env:G0_ROOT 'verify') -Recurse -File -Filter '*.ps1')",
    "$proof=@{}",
    "foreach($file in $files){",
    "  $tokens=$null;$problems=$null",
    "  $ast=[System.Management.Automation.Language.Parser]::ParseFile($file.FullName,[ref]$tokens,[ref]$problems)",
    "  if($problems.Count){throw ($file.Name+': '+($problems.Message -join '; '))}",
    "  $calls=$ast.FindAll({param($node) $node -is [System.Management.Automation.Language.CommandAst]},$true)",
    "  $proof[$file.Name]=@(foreach($call in $calls){",
    "    $op=$call.GetCommandName()",
    "    if($op -eq 'stage'){'stage:'+$call.CommandElements[1].Extent.Text.Trim([char]39)}elseif($op){$op}",
    "  })",
    "}",
    "$proof|ConvertTo-Json -Compress -Depth 4"
  ].join("\n")));
  for(const name of ["ordinary-window.ps1","owned-windows.ps1","window-modes.ps1","dialog.ps1","close-window.ps1"])assert.ok(docs[name]);
  const dialog=docs["dialog.ps1"];
  for(const action of dialog)assert.doesNotMatch(action,/^(?:SendKeys|Set-Clipboard|Get-Clipboard)$/i);
  let last=-1;
  for(const step of ["navigatePrivate","stage:verified-private-directory-and-native-official-basename","stage:exact-qa-file-name-confirmed","stage:click-owned-idok"]){
    const index=dialog.indexOf(step);assert.ok(index>last,"missing or out-of-order: "+step);last=index;
  }
  const menu=docs["window-modes.ps1"];
  const shot=menu.indexOf("titleProof");
  assert.ok(shot>0&&menu.slice(0,shot).filter(op=>op==="retainProof").length>=2);
});
test("the native chooser refuses an existing default target or a fabricated extension before window interaction",{skip:process.platform!=="win32"},async()=>{
  await using job=await temporary();
  const d=join(job.path,"native-save-test"),path=join(d,"少女计划-朝仓澪存档.json");
  await mkdir(d);await writeFile(path,"keep",{flag:"wx"});
  for(const [file,reason] of [[path,"Unexpected QA file existence"],[path+".json","Wrong private export target"]]){
    const outcome=powershell([
      "$dialog=Join-Path $env:G0_ROOT 'verify/dialog.ps1'",
      "try{& $dialog -GamePid $PID -Kind save -Path $env:G0_CASE; throw 'Unexpectedly accepted'}",
      "catch{[Console]::WriteLine($_.Exception.Message)}"
    ].join("\n"),{TMP:scratch,TEMP:scratch,G0_CASE:file});
    assert.equal(outcome,reason);
  }
  assert.equal(await readFile(path,"utf8"),"keep");
});

// The PowerShell parser treats Add-Type as a string; compile the actual
// embedded implementation without invoking the native observer or any game.
test("the normal-launch observer builds against its deployed .NET assemblies",{
  skip:process.platform!=="win32"&&!process.env.G0_NATIVE_CSC
},async()=>{
  await using job=await temporary();
  const script=await readFile(join(desktop,"verify/ordinary-window.ps1"),"utf8");
  const source=script.replaceAll("\r\n","\n").split("$nativeSource=@'\n")[1]?.split("\n'@")[0];
  assert.ok(source?.includes("public sealed class G0Ordinary"));
  await writeFile(join(job.path,"observer.cs"),source);
  const csc=process.env.G0_NATIVE_CSC??join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319/csc.exe");
  const compile=spawnSync(csc,["/nologo","/target:library","/warn:0","/r:System.dll","/r:System.Drawing.dll","/r:System.Core.dll","/out:observer.dll","observer.cs"],{
    cwd:job.path,windowsHide:true,timeout:25000,encoding:"utf8"
  });
  assert.equal(compile.status,0,compile.error?.message??compile.stdout+compile.stderr);
  assert.equal((await readFile(join(job.path,"observer.dll"))).toString("ascii",0,2),"MZ");
});
