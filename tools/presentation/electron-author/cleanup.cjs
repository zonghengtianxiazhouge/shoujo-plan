'use strict';
/* Chromium can flush its profile *after* Electron's quit/Node exit callbacks.
   This post-exit helper can erase only the exact private directory claimed by
   this process. It has no IPC, no renderer input, and never starts a game. */
const {spawn}=require('node:child_process');
const {mkdirSync,mkdtempSync,realpathSync,writeFileSync,rmSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const {tmpdir}=require('node:os');
const path=require('node:path');
const marker='.g1-author-owned';
const posix=`
dir=$1; token=$2; owner=$3
i=0; while kill -0 "$owner" 2>/dev/null && [ "$i" -lt 100 ]; do sleep 0.1; i=$((i+1)); done
if kill -0 "$owner" 2>/dev/null; then exit 1; fi
[ ! -L "$dir" ] && [ -d "$dir" ] && [ -f "$dir/.g1-author-owned" ] || exit 1
[ "$(cat "$dir/.g1-author-owned")" = "$token" ] || exit 1
rm -rf -- "$dir"
`;
// Native values travel only in the child's process environment, never as code.
const windows=`
$p=$env:SHOUJO_G1_TEMP; $token=$env:SHOUJO_G1_TOKEN; $ownerId=[int]$env:SHOUJO_G1_OWNER
for($i=0; $i -lt 100 -and (Get-Process -Id $ownerId -ErrorAction SilentlyContinue); $i++){Start-Sleep -Milliseconds 100}
if(Get-Process -Id $ownerId -ErrorAction SilentlyContinue){exit 1}
if(-not (Test-Path -LiteralPath $p -PathType Container)){exit 0}
if(((Get-Item -LiteralPath $p).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){exit 1}
if([IO.File]::ReadAllText([IO.Path]::Combine($p,'.g1-author-owned')) -ne $token){exit 1}
for($i=0; $i -lt 20 -and (Test-Path -LiteralPath $p); $i++){
  Remove-Item -LiteralPath $p -Force -Recurse -ErrorAction SilentlyContinue
  if(Test-Path -LiteralPath $p){Start-Sleep -Milliseconds 100}
}
`;
function ownPreviewProfile(){
  const base=realpathSync(tmpdir()),profile=mkdtempSync(path.join(base,'shoujo-g1-author-'));
  const token=randomUUID();
  mkdirSync(profile,{recursive:true,mode:0o700});
  writeFileSync(path.join(profile,marker),token,{flag:'wx',mode:0o600});
  let armed=false;
  const arm=()=>{
    if(armed)return;
    armed=true;
    if(path.dirname(profile)!==base||!/^shoujo-g1-author-[A-Za-z0-9_-]{6}$/.test(path.basename(profile)))return;
    const flags={detached:true,stdio:'ignore',windowsHide:true};
    try{
      const worker=process.platform==='win32'
        ?spawn(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
          ['-NoLogo','-NoProfile','-NonInteractive','-Command',windows],
          {...flags,env:{...process.env,SHOUJO_G1_TEMP:profile,SHOUJO_G1_TOKEN:token,SHOUJO_G1_OWNER:String(process.pid)}})
        :spawn('/bin/sh',['-c',posix,'clear-g1-private-profile',profile,token,String(process.pid)],flags);
      worker.once('error',()=>{try{rmSync(profile,{recursive:true,force:true});}catch{}});
      worker.unref();
    }catch{try{rmSync(profile,{recursive:true,force:true});}catch{}}
  };
  return {path:profile,arm};
}
module.exports={ownPreviewProfile};
