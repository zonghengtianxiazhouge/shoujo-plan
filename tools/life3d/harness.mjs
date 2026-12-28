import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

export const out=process.env.SHOUJO_LIFE_OUT??"dist/life-evidence";
export const report=(file,data)=>writeFile(out+"/"+file+".json",JSON.stringify(data,null,2)+"\n");
export async function browserRun(run, size={width:1536,height:864}, expectedConsoleError=()=>false) {
  const port=process.env.TEST_PORT||"45176", base="http://127.0.0.1:"+port+"/";
  const server=spawn(process.execPath,["tools/serve-town-model.mjs"],{
    env:{...process.env,SHOUJO_TOWN_PORT:port},stdio:["ignore","pipe","inherit"],
  });
  let b;
  try{
    await new Promise((ok,no)=>{server.once("exit",code=>no(Error("Server: "+code)));server.stdout.once("data",ok);});
    await mkdir(out,{recursive:true});
    b=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,
      args:process.platform==="win32"?["--use-angle=d3d11"]:[]});
    const context=await b.newContext({viewport:size,acceptDownloads:true,timezoneId:"Asia/Hong_Kong"});
    const errors=[];
    // The exact connection probe is stubbed at page level by enterTestTown.
    await context.route(/^https?:/,route=>{
      const url=route.request().url();
      if(url.startsWith(base)&&!new URL(url).pathname.startsWith("/model/"))return route.continue();
      errors.push("Unexpected model or external request");return route.abort();
    });
    context.on("page",page=>{
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",m=>{
        if(m.type()==="error"&&!m.text().includes("'http://[::1]:*'")&&!expectedConsoleError(m)){console.error(m.text());errors.push(m.text());}
      });
    });
    await context.addInitScript(()=>{
      window.events=[];
      document.addEventListener("life-frame",({detail:f})=>{
        window.firstMs??=Math.round(performance.now());
        const old=window.current;
        window.current=f;
        if(!old||[old.place,old.action,old.clip,old.serial,old.frame,old.paused].join()!==
          [f.place,f.action,f.clip,f.serial,f.frame,f.paused].join())window.events.push(f);
      },true);
    });
    const page=await context.newPage();
    await run(page,base,context);
    assert.deepEqual(errors,[]);
  }finally{
    await b?.close();server.kill();
  }
}

export async function wait(page,check) {
  try{
    await page.waitForFunction(check=>window.current && Object.entries(check)
      .every(([k,v])=>v===window.current[k]),check,{timeout:20000});
  }catch(e){
    console.error("wanted",check,"last transitions",await page.evaluate(()=>window.events.slice(-3)));
    throw e;
  }
  return page.evaluate(()=>window.current);
}
export async function studio(page,place,anchor,clip,hour=9,rain=false,lens="life",seek=0) {
  await page.evaluate(({place,anchor,clip,hour,rain,lens,seek})=>{
    const set=(id,val)=>{const s=document.querySelector("#"+id);s.value=val;if(s.value==="")throw Error(id+" "+val);s.onchange();};
    document.querySelector("#rain").checked=rain;
    set("hour",hour);set("place",place);set("anchor",anchor);
    if(document.querySelector("#clip").value!==clip)set("clip",clip);
    set("lens",lens);
    const slider=document.querySelector("#seek");slider.value=seek;slider.oninput();window.current=null;
  },{place,anchor,clip,hour,rain,lens,seek});
  return wait(page,{place,anchor,clip:anchor==="privacy"?"":clip});
}
