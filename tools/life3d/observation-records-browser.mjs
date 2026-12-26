import { chooseQuality } from "./camera-controls.mjs";
import assert from "node:assert/strict";
import {browserRun} from "./harness.mjs";
import {go,settings,loadFile,startTown} from "../frontend-browser.mjs";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
// Release the simulator's heap before opening the embedded 3D pack in a low-memory browser runner.
const temp=await mkdtemp(join(tmpdir(),"shoujo-terminal-check-")),source=join(temp,"ending.json");
try {
execFileSync(process.execPath,["--input-type=module","-e",`import {officialTown} from "./src/app/town-session.ts";import {DAY_MS} from "./src/core/clock.ts";import {writeManualSave} from "./src/storage/schemas.ts";import {writeFileSync} from "node:fs";const e=officialTown().start(19);e.advanceVirtual(30*DAY_MS);writeFileSync(process.argv[1],writeManualSave(e.snapshot()));`,source]);
await browserRun(async p=>{
  // Software WebGL in CI: verify a real frame, then keep it paused while testing player controls.
  await p.clock.install();await p.clock.pauseAt(new Date(Date.now()+1000));
  await p.goto(new URL("../../dist/少女计划/打开3D.html",import.meta.url).href+"?meter");
  await startTown(p);
  await chooseQuality(p,"low");
  // Staged uploads need animation frames even before the inventory appears.
  for(let i=0;i<100&&!await p.evaluate(()=>!!window.current);i++){await p.clock.fastForward(17);await p.waitForTimeout(50);}
  await p.locator("canvas[data-inventory]").waitFor();
  assert.equal(await p.evaluate(()=>window.current?.place),"room");
  const inspect=p.locator("#inspect-observation"),summary=inspect.locator(":scope>summary");
  assert.ok(!await inspect.isVisible());assert.equal(await p.locator("#character-inspector").count(),0);
  await settings(p,"general");await p.locator("#transparent-mode").check();await go(p,"observe");
  await summary.press("Enter");await p.locator("#inspector-person").selectOption("rina");
  await p.locator('button[data-mode="text"]').click();assert.equal(await p.locator("#inspector-person").inputValue(),"rina");
  await p.locator("[data-mode=\"3d\"]").click();
  // The inspection sheet covers the camera at 640×480. Use the keyboard
  // so the same selection remains open while entering and leaving fullscreen.
  const zoom=async()=>{
    await p.locator("#scene-camera-toggle").press("Enter");
    await p.locator("#scene-zoom").press("Enter");
  };
  await zoom();
  await p.waitForFunction(()=>document.fullscreenElement?.id==="player",undefined,{polling:100});
  assert.ok(await summary.isVisible());
  assert.equal(await p.locator("#inspector-person").inputValue(),"rina");
  await zoom();await p.waitForFunction(()=>!document.fullscreenElement,undefined,{polling:100});
  await settings(p,"general");await p.locator("#transparent-mode").uncheck();
  assert.equal(await p.locator("#inspector-person").count(),0);
  await loadFile(p,await readFile(source,"utf8"));
  await go(p,"observe");const card=p.locator("#life-ending");assert.match(await card.innerText(),/BAD END · 当时只道是寻常/);
  await card.getByRole("button",{name:"回顾往昔"}).click();assert.equal(await p.locator("#player").getAttribute("data-page"),"archive");
  await go(p,"observe");const pick=p.waitForEvent("filechooser");await card.getByRole("button",{name:"读取存档"}).click();assert.equal((await pick).isMultiple(),false);
  console.log("PASS 3D 直开包实帧、键盘人物状态、切换文字/场景、全屏状态、退出全知清空、共享 BAD END 回顾/读档。");
},{width:640,height:480},{fileOnly:true});
}finally{await rm(temp,{recursive:true,force:true});}
