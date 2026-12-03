// Fixture harness. It loads the real GLBs without starting a simulation.
import {build} from "esbuild";
import {coverage,clips} from "./coverage.ts";
import {decks} from "./decks.ts";
import {setting} from "../../src/life3d/routine.ts";
import {browserRun,report} from "./harness.mjs";
import assert from "node:assert/strict";

const bundle=await build({stdin:{contents:`
import {createStage} from "./src/life3d/stage.ts";
window.start=async()=>{
  const stage=await createStage(document.querySelector("canvas"));
  window.check=async (r)=>{
    const shot={place:r.scene,anchor:r.anchor,sequence:r.clip?[r.clip]:[],reverse:false,leg:-1,private:!r.clip,layered:false};
    const town={id:"lead",location:r.scene,action:null,concurrent:[],present:[],expression:"Calm",journey:null};
    stage.reset();await stage.update({time:39600000,rate:1,paused:true,weather:"dry",town,shot});
    const frames=[];
    for(const phase of [.12,.42,.71]){
      stage.seek(phase*(stage.clips[r.clip]?.seconds||1));
      stage.frame(.01);
      frames.push(window.current);
    }
    return frames;
  };
};`,resolveDir:process.cwd()},format:"iife",bundle:true,write:false});
const long=process.argv.includes("--routines");
const table=long?new Map(decks().map(group=>[group.sequence.join()+group.venue,group.sampledClips])):null;
const mapped=coverage().flatMap(r=>r.cases.flatMap(c=>{
  const names=table?.get(c.sequence.join()+setting(c.scene,c.anchor,c.sequence))??c.sequence;
  const extra=long&&["desk","table","living-room","bench"].includes(c.anchor)?table.get("drink_sit"):[];
  return [...(names.length?names:[""]),...extra].map(clip=>({scene:c.scene,anchor:c.anchor,clip}));
}));
const variants=[...new Map(mapped.map(r=>[JSON.stringify(r),r])).values()].sort((a,b)=>a.scene.localeCompare(b.scene));
await browserRun(async(page,base)=>{
  await page.route("**/matrix*?meter",r=>r.fulfill({contentType:"text/html",body:
    '<canvas style="width:640px;height:360px"></canvas>'}));
  await page.goto(base+"matrix?meter");
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(()=>window.start());
  for(const r of variants){
    const frames=await page.evaluate(r=>window.check(r),r);
    for(const f of frames){
      assert.equal(f.place,r.scene);assert.equal(f.anchor,r.anchor);assert.equal(f.clip,r.clip);
      assert.ok(f.drawCalls>2&&f.files<=3&&f.position.every(Number.isFinite));
      assert.equal(f.visible,!!r.clip);
      assert.deepEqual(f.props.sort(),[...(clips[r.clip]?.props??[])].sort());
    }
    if(r.clip)assert.ok(frames[2].at>frames[0].at);
  }
  console.log("独立映射镜头",variants.length,"实绘帧",variants.length*3);
  await report(long?"long-variants":"variants",variants);
});
