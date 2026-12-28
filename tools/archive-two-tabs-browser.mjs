import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { townEnding } from "../src/content/town/simulation.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import { readArchive } from "../src/storage/timeline.ts";
import { TOWN_ARCHIVE_KEY } from "../src/storage/town-format.ts";
import { townAfterGoodEnd } from "../tests/fixtures/town-save-cases.ts";
import { createFixture,downloadText,go,loadFile,resumeTestTown } from "./frontend-browser.mjs";
import { inspectPlayer,singleFrame } from "./player-check.mjs";

const town=officialTown();
function crisis(){
  const world=town.start(19);
  for(const place of ["supermarket","convenience","bakery","cafe","park","library","room"])
    sendLifeInput(world,{type:"environment",place,closed:true});
  for(let day=0;day<50&&!townEnding(world);day++)world.advanceVirtual(DAY_MS);
  assert.equal(townEnding(world)?.kind,"bad");
  assert.ok(world.ended);
  return world;
}
const bad=crisis(),good=townAfterGoodEnd(town);
const bytes=page=>page.evaluate(key=>localStorage.getItem(key),TOWN_ARCHIVE_KEY);
async function committed(page,size){
  await page.waitForFunction(({key,size})=>JSON.parse(localStorage.getItem(key)??"[]").length===size,
    {key:TOWN_ARCHIVE_KEY,size});
  return bytes(page);
}
const folder=(page,ending)=>page.locator("#page-archive .archive-folder").filter({
  has:page.locator("summary",{hasText:ending}),
});
async function readEnding(page,world,title){
  await loadFile(page,writeManualSave(world.snapshot()));
  await go(page,"observe");
  const end=page.locator("#life-ending").filter({hasText:title});
  await end.waitFor();
  if(world===bad)await end.getByRole("button",{name:"回顾往昔"}).press("Enter");
  else await go(page,"archive");
  await singleFrame(page,"archive");
  await folder(page,title).locator("summary").waitFor();
}
async function verifyDownload(page,world,title){
  const item=folder(page,title);
  await item.locator("summary").click();
  const exported=readArchive(await downloadText(page,item.getByRole("button",{name:"下载只读档案"})));
  assert.equal(exported.endedAtMs,townEnding(world).at);
  assert.match(exported.entries.at(-1).payload,new RegExp(title));
}

await inspectPlayer(async (shared,session)=>{
  // Both readers predate either write. An independent, newly opened page
  // must be able to see the merged archive rather than an in-memory view.
  const first=await createFixture(shared),stale=await createFixture(shared);
  await readEnding(first,bad,"BAD END");
  const before=await committed(first,1);
  await go(first,"observe");
  const [chooser]=await Promise.all([first.waitForEvent("filechooser"),
    first.locator("#life-ending").getByRole("button",{name:"读取存档"}).press("Enter")]);
  assert.equal(chooser.isMultiple(),false);
  await chooser.setFiles([]);
  await readEnding(stale,good,"GOOD END");
  const after=JSON.parse(await committed(stale,2));
  assert.equal(after[0],JSON.parse(before)[0],"Stale writer replaced an earlier ending");
  assert.match(readArchive(after[1]).entries.at(-1).payload,/GOOD END/);
  const reader=await createFixture(shared);
  await go(reader,"archive");
  await verifyDownload(reader,bad,"BAD END");
  await verifyDownload(reader,good,"GOOD END");
  await shared.close();

  const noLock=await session();
  await noLock.addInitScript(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
  const local=await createFixture(noLock);
  await local.evaluate(([key,source])=>localStorage.setItem(key,source),[TOWN_ARCHIVE_KEY,before]);
  await local.reload();
  await resumeTestTown(local);
  await readEnding(local,good,"GOOD END");
  assert.equal(await folder(local,"BAD END").count(),1);
  await verifyDownload(local,good,"GOOD END");
  assert.equal(await bytes(local),before,"The local-only ending must not overwrite persisted bytes");
  await noLock.close();
});
console.log("双窗隔离：陈旧写入保留两种结局，缺少锁时仅本页导出新结局。");
