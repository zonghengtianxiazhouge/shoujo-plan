// Run from the repository root after packaging the Windows 3D client.
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {openGame} from "./game.mjs";
import {mkdtemp,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const profile=await mkdtemp(resolve(tmpdir(),"shoujo-prologue-"));
const exe=resolve("desktop/release/win-unpacked/少女计划.exe");
const app=await launch("electron",{exe,nativeViewport:true},profile);
try{
  const p=app.page;
  const shot=async name=>{
    if(!process.argv.includes("--screenshots"))return;
    await mkdir("dist/life-evidence",{recursive:true});
    await p.screenshot({path:"dist/life-evidence/"+name+".png",animations:"disabled"});
  };
  const start=p.locator("#town-start"),story=p.locator(".town-story-link"),walk=p.locator(".town-walk-link");
  await start.waitFor();
  await p.keyboard.press("Tab");
  assert.ok(await start.evaluate(el=>el===document.activeElement));
  await p.evaluate(()=>document.fonts.ready);
  assert.ok(await walk.isVisible());
  await shot("title");
  const book=p.getByRole("dialog",{name:"序章"});
  await story.click();
  assert.equal(await book.locator("p").count(),7);
  await shot("prologue");
  await book.locator("p").last().scrollIntoViewIfNeeded();
  await p.keyboard.press("Escape");
  assert.ok(await story.evaluate(el=>el===document.activeElement));
  await story.click();
  assert.equal(await book.locator("div").evaluate(el=>el.scrollTop),0);
  await book.getByRole("button",{name:"返回"}).click();
  assert.equal(await p.locator("#time,canvas").count(),0);
  const first=await openGame(app,{});
  assert.equal(first.firstScene,"room");
  assert.equal(first.firstAction,"prepare");
  await shot("apartment");
  requireCleanExit(await normalExit(app));
  console.log("3D 开场：键盘、序章往返、自由探索入口、公寓首帧及正常退出通过。");
}finally{await app.close();}
