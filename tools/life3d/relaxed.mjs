import { clickLens } from "./camera-controls.mjs";
// Find the first matching moment on the unmodified game's own timeline.
// No forced action, mood or edited save. Load that moment in the formal player.
import assert from "node:assert/strict";
import {officialTown} from "../../src/app/town-session.ts";
import {observeWorld} from "../../src/observation/adapter.ts";
import {writeManualSave} from "../../src/storage/schemas.ts";
import {shotFor} from "../../src/life3d/catalog.ts";
import {Playback} from "../../src/life3d/playback.ts";
import {clips,places} from "./coverage.ts";
import {browserRun,out,wait,report} from "./harness.mjs";
import {go,loadFile,startTown} from "../frontend-browser.mjs";
const poses=["lesson__prop","lesson__prop_left","lesson__drift","lesson__doze","sit__arch","sit__stretch"];

export function snapshots(){
  const t=officialTown(),e=t.start(),origin=e.nowMs, results=new Map();
  const need=new Set(poses);
  const player=new Playback(clips,places);
  for(let i=1;i<=1440*20&&need.size;i++){
    e.advanceVirtual(60000);
    const view=observeWorld(e,t.config.life),town=view.town;
    if(!town?.action||!["room","classroom"].includes(town.location))continue;
    const shot=shotFor(town);
    if(!["lesson","sit"].includes(shot.sequence[0]))continue;
    player.reset();player.update({...view,town,shot});
    const {clip,seconds}=player.advance(0);
    if(need.has(clip)&&seconds/clips[clip].seconds<.42){
      results.set(clip,{minutes:(e.nowMs-origin)/60000,save:writeManualSave(e.snapshot()),id:town.action.id,seconds});
      need.delete(clip);
    }
  }
  assert.deepEqual([...need],[]);
  return results;
}
export async function relaxed(page,take=(_name,run)=>run()){
  const samples=snapshots(),records=[];
  for(const clip of poses){
    const {id,minutes,save}=samples.get(clip);
    const lens=name=>clickLens(page,name);
    await loadFile(page,save);await page.evaluate(()=>window.current=null);await go(page,"observe");
    await lens("life");
    const start=await wait(page,{action:id,clip});
    const until=f=>page.waitForFunction(({t,k})=>window.current.clip===k&&window.current.at>=t,
      {t:f*clips[clip].seconds,k:clip},{timeout:40000});
    await take(id+" · "+clip,async()=>{
      await until(.42);
      const pose=await wait(page,{action:id,clip});
      await page.screenshot({path:out+"/game-"+clip+".jpg",quality:94});
      if(clip.startsWith("lesson")){
        await lens("close");
        if(clip.startsWith("lesson__prop")){
          await until(.50);
          await page.locator("canvas:visible").screenshot({path:out+"/close-"+clip+".jpg",quality:96});
          await until(.57);await lens("hands");await until(.66);
          await page.locator("canvas:visible").screenshot({path:out+"/side-"+clip+".jpg",quality:96});
        }
        await until(.71);await lens("life");
      }
      await until(.96);
      const end=await wait(page,{action:id,clip});
      assert.equal(end.serial,start.serial);
      console.log(minutes,id,clip,pose.at.toFixed(2));
      records.push({minutes,start,pose,end});
    });
  }
  await report("relaxed",records);
}
if(import.meta.main)await browserRun(async(page,base)=>{
  await page.goto(base+"life.html?meter");
  await startTown(page);
  await wait(page,{clip:"write"});
  await relaxed(page);
});
