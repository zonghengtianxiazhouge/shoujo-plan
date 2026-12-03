import {previewPose} from "../../src/life3d/preview.ts";
import {readFile,mkdir} from "node:fs/promises";
import {browserRun,wait,studio,out} from "./harness.mjs";

const {places}=JSON.parse(await readFile("assets/life3d/places.json"));
const args=process.argv.slice(2);
await mkdir(out+"/shots",{recursive:true});
await browserRun(async(page,base)=>{
  await page.goto(base+"studio.html?meter&single");await wait(page,{clip:"write"});
  await page.locator("button").click();
  await page.addStyleTag({content:"header,footer,#info{display:none}"});
  for(const key of args.length?args:Object.keys(places)){
    const [id,a,h,sky,lens]=key.split("/");
    for(const anchor of a?[a]:Object.keys(places[id].anchors)){
      const s=id+"."+anchor,clip=previewPose(id,anchor);
      await studio(page,id,anchor,clip,Number(h||9),sky==="rain",lens,.31);
      await page.screenshot({animations:"disabled",path:out+"/shots/"+s+(h?"-"+h:"")+(sky||"")+(lens||"")+".jpg",quality:91});
    }
  }
},{width:960,height:540});
