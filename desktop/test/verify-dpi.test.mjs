import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {dpiScript,rectFits,scanImage} from "../verify/dpi.mjs";
import {requireCleanExit} from "../verify/process.mjs";
function header(w,h){const b=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;}
test("DPI: physical screenshot follows device scale; formal 3D intentionally caps high quality at 1.6 or 1440 lines",()=>{
  for(const dpr of [1,1.25,1.5,2]){
    const scale=Math.min(dpr,1.6);
    const r=scanImage(header(800*dpr,600*dpr),{viewport:[800,600],dpr,canvasCss:[500,350],quality:"high",buffer:[Math.floor(500*scale),Math.floor(350*scale)]});
    assert.ok(r.screenMatches&&r.bufferMatches);
  }
  const r=scanImage(header(100,100),{viewport:[1000,1000],dpr:2,canvasCss:[1000,1200],quality:"high",buffer:[1200,1440]});
  assert.equal(r.screenMatches,false);assert.equal(r.bufferMatches,true);
  const low=scanImage(header(1000,1000),{viewport:[1000,1000],dpr:1,canvasCss:[1000,1200],quality:"low",buffer:[600,720]});assert.ok(low.bufferMatches);
});
test("DPI: missing/offscreen/zero native control rectangles do not pass",()=>{
  const screen=[-1000,0,0,700];assert.ok(rectFits([-900,40,-800,70],screen));
  for(const bad of [null,[0,0,1,0],[-1100,12,-800,50],[0,1,10,10]])assert.equal(rectFits(bad,screen),false);
});
test("Windows parses the inline native DPI observer before use",{skip:process.platform!=="win32"},()=>{
  const code="$t=$null;$e=$null;[Management.Automation.Language.Parser]::ParseInput($env:G0_DPI_TEXT,[ref]$t,[ref]$e)|Out-Null;if($e.Count){throw ($e.Message -join '; ')}";
  const r=spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(code,"utf16le").toString("base64")],{env:{...process.env,G0_DPI_TEXT:dpiScript},encoding:"utf8",timeout:15000});
  assert.equal(r.status,0,r.stderr??r.error?.message);
});
test("normal process shutdown requires both real Win32 and observed Node game/wrapper success",()=>{
  const ok={native:{exited:true,closeDelivered:true,exitCode:0,hex:"0x00000000"},nodeExitCode:0,nodeSignal:null,wrapper:false};assert.equal(requireCleanExit(ok),ok);
  for(const changed of [{native:{...ok.native,exitCode:null}},{native:{...ok.native,exitCode:3221225477}},{nodeExitCode:null},{nodeExitCode:1,wrapper:true},{nodeSignal:"SIGTERM"}])
    assert.throws(()=>requireCleanExit({...ok,...changed}),/Normal exit is not verified/);
});
