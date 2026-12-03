// Exercise the actual two-minute preview, including jumping back and forth on paper.
import assert from "node:assert/strict";
import {browserRun,out,wait,report} from "./harness.mjs";
import {clips} from "./coverage.ts";

await browserRun(async(page,base)=>{
  const el=id=>page.locator("#"+id);
  await page.goto(base+"studio.html?meter");
  await wait(page,{clip:"write"});
  await el("play").click();await wait(page,{paused:true});
  const snapshot=async name=>{
    await page.waitForTimeout(380);
    await page.screenshot({path:out+"/"+name+".jpg",quality:92});
  };
  async function at(offset) {
    await el("seek").evaluate((s,t)=>{
      s.value=t/120;s.oninput();window.current=null;
    },offset);
    const f=await wait(page,{paused:true});
    assert.ok(Math.abs(f.elapsed%120-offset)<.07);
    assert.ok(f.at>=0&&f.at<clips[f.clip].seconds);
    assert.deepEqual([...f.props].sort(),[...clips[f.clip].props].sort());
    return {clip:f.clip,seconds:f.at,ink:f.ink};
  }
  const turns={};
  for(const id of ["write","draw"]){
    await el("clip").selectOption(id);await el("lens").selectOption("hands");
    const start=await at(3);
    assert.equal(start.ink.length,0);
    const done=await at(118);assert.equal(done.ink.length,4);
    await snapshot(id+"-first");
    assert.deepEqual(await at(3),start);
    await at(119.88);await el("play").click();
    await wait(page,{clip:id+"__page"});
    await el("play").click();
    const pageTurn=await at(2.2);assert.deepEqual(pageTurn.ink,done.ink);
    const newPage=await at(9);
    assert.equal(newPage.clip,id+"__alt_base");assert.equal(newPage.ink.length,0);
    const next=await at(118);assert.equal(next.ink.length,4);
    await snapshot(id+"-second");
    turns[id]={start,done,pageTurn,newPage,next};
  }
  await el("lens").selectOption("life");
  const frames={};
  for(const id of ["read","lesson","eat","cook_prep","dishes","window","sleep","music","call","buy","walk","jog"]){
    await el("clip").selectOption(id);
    frames[id]=[];
    for(let r=0;r<2;r++){
      const names=[];
      for(const time of [3,19,35,50,65,79,96,114]){
        const f=await at(time);names.push(f.clip);
        if(!r&&time===35)await snapshot("long-"+id);
      }
      assert.ok(new Set(names).size>=2,id);
      frames[id].push(names);
      if(!r)await el("roll").click();
    }
    assert.notDeepEqual(frames[id][0],frames[id][1]);
  }
  await el("clip").selectOption("write");
  await page.setViewportSize({width:390,height:844});
  await snapshot("long-mobile");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1440,height:810});
  await el("mode").selectOption("single");
  await el("clip").selectOption("jog__pace");await wait(page,{clip:"jog__pace"});
  await el("play").click();
  await page.waitForFunction(()=>window.current.at>1.42);
  await el("play").click();
  const frozen=await wait(page,{paused:true});
  await snapshot("motion-spring");
  await el("physics").uncheck();await snapshot("motion-plain");
  await el("physics").check();
  const back=await wait(page,{paused:true});
  assert.equal(frozen.at,back.at);assert.deepEqual(frozen.position,back.position);
  await page.goto(base+"studio.html?meter&clip=lesson__prop&lens=close");
  await wait(page,{frame:"close",place:"classroom",anchor:"desk",clip:"lesson__prop"});
  await report("phrases",{turns,frames,comparison:frozen});
  console.log("翻页、往返拖动、两种笔迹、12 组随机换序和窄屏通过");
});
