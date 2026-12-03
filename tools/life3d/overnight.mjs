// One unbroken player session, no loading saves or synthetic browser clock.
import {startTown} from "../frontend-browser.mjs";
import assert from "node:assert/strict";
import { browserRun,report,wait } from "./harness.mjs";
import { officialTown } from "../../src/app/town-session.ts";
import { observeWorld } from "../../src/observation/adapter.ts";

await browserRun(async (page,base)=>{
  await page.goto(base+"life.html?meter");
  await startTown(page);
  await wait(page,{action:"prepare"});
  await page.locator("#speed").selectOption("custom");
  await page.locator("#speed-value").fill("120");await page.locator("#speed-value").press("Enter");
  await wait(page,{rate:120});
  const town=officialTown(), ref=town.start();
  await page.waitForFunction(end=>window.current.time>end,ref.nowMs+1177*60000,{timeout:690000});
  const seen=await page.evaluate(()=>window.events);
  const actions=new Set(), frames=[];
  for(const f of seen){
    ref.advanceVirtual(f.time-ref.nowMs);
    const expected=observeWorld(ref,town.config.life).town;
    assert.equal(f.action,expected.action?.id);
    assert.equal(f.serial,expected.action?.serial);
    if(!expected.journey)assert.equal(f.place,expected.location);
    if(f.action==="shower")assert.equal(f.visible,false);
    assert.ok(f.files<=3);
    actions.add(f.action);
    if(frames.at(-1)?.serial!==f.serial||frames.at(-1)?.anchor!==f.anchor||frames.at(-1)?.place!==f.place)
      frames.push(f);
  }
  for(const id of ["prepare","shower","cook","eat-home","sleep","drink","walk","morning-class","staples","listen-rain","afternoon-class"])
    assert.ok(actions.has(id),id);
  await report("overnight",{samples:seen.length,actions:[...actions],frames});
  console.log("正式网页连续观察通过",seen.length,"次切换",actions.size,"种行动");
});
