// Offline workshop only: this command never starts the player or opens a save.
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const entry=pathToFileURL(resolve(process.argv[2]||"dist/汐风日记/看场景.html"));
entry.search="?meter";
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:["--enable-unsafe-swiftshader"]});
try{
  const page=await browser.newPage({viewport:{width:768,height:432},offline:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",e=>{if(e.type()==="error")errors.push(e.text());});
  page.setDefaultTimeout(45000);
  await page.addInitScript(()=>{
    document.addEventListener("life-frame",e=>{window.lastShot=e.detail;},true);
  });
  async function frame(wanted,minimum=0){
    const match=await page.waitForFunction(({wanted,minimum})=>{
      const f=window.lastShot;
      if(f&&f.elapsed>=minimum&&Object.entries(wanted).every(([key,v])=>f[key]===v))return f;
    },{wanted,minimum});
    const f=await match.jsonValue();await match.dispose();
    assert.ok(f.visible&&f.drawCalls>0&&f.triangles>0,JSON.stringify(wanted));
    assert.deepEqual(f.relight?.issues??[],[]);
    return f;
  }
  await page.goto(entry.href);
  await frame({atelier:true,clip:"write"},2.27);
  await page.click("#play");
  const still=await frame({paused:true});
  for(const [id,value,wanted] of [
    ["grade",null,{renderQuality:"high",atelier:false}],
    ["grade",null,{renderQuality:"enhanced",atelier:true}],
    ["hour","21",{time:75600000}],
    ["rain",null,{rain:true}],
    ["rain",null,{rain:false}],
  ]){
    if(value)await page.selectOption("#"+id,value);else await page.click("#"+id);
    const changed=await frame({...wanted,paused:true,clip:still.clip});
    assert.ok(Math.abs(changed.at-still.at)<.001,"换光或天气改变了暂停姿态");
  }
  for(const [id,wanted] of [
    ["left",{anchor:"view-left",place:"room",atelier:true}],
    [null,{anchor:"view-right",place:"room",atelier:true}],
    ["studio2",{anchor:"view-studio2",place:"commerce"}],
    ["class",{place:"classroom",clip:"lesson"}],
    ["roof",{place:"rooftop"}],
    ["sunset",{place:"room",anchor:"desk"}],
  ]){
    if(id)await page.selectOption("#scene",id);else await page.click("#next");
    await frame({...wanted,paused:true});
    if(id==="class"){
      await page.click("#hide");await page.locator("#show").waitFor();
      await page.click("#show");await page.locator("#scene").waitFor();
    }
  }
  await page.click("#play");
  await page.waitForFunction(()=>!window.lastShot.paused&&window.lastShot.at>2.18);
  assert.deepEqual(errors,[]);
  console.log("工坊检片：暂停换光、天气、镜头、清屏和恢复播放通过。");
}finally{await browser.close();}
