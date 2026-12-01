import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const b=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
try{
  for(const name of ["viv","lean","sift"]){
    const c=await b.newContext({offline:true});
    const p=await c.newPage(),net=[],errors=[];
    p.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url());});
    p.on("pageerror",e=>errors.push(e.message));
    await p.goto(new URL("./out/"+name+".html",import.meta.url).href);
    await p.waitForFunction(()=>document.querySelector("pre")?.dataset.status!=="running");
    assert.equal(await p.locator("pre").getAttribute("data-status"),"pass",await p.locator("pre").innerText());
    assert.deepEqual(net,[]);assert.deepEqual(errors,[]);
    const r=JSON.parse(await p.locator("pre").innerText());
    console.log(JSON.stringify({name,chromium:b.version(),network:net.length,errors:errors.length,directMs:r.viv?.directMs,outcomes:r.outcomes??r.viv?.outcomes,match:r.match}));
    await c.close();
  }
}finally{await b.close();}
