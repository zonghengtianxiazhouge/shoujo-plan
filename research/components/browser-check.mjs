import {chromium} from "playwright-core";
import assert from "node:assert/strict";
const b=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
try{
  for(const name of ["lean","xstate","ajv","jsonlogic","combo","ajv-runtime","ajv-runtime-open"]){
    const ctx=await b.newContext({offline:true});const page=await ctx.newPage();const net=[],errors=[];
    page.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url())});page.on("pageerror",e=>errors.push(e.message));
    await page.goto(new URL("./out/"+name+".html",import.meta.url).href);
    await page.waitForFunction(()=>document.querySelector("pre")?.dataset.status!=="running");
    const pre=page.locator("pre"), status=await pre.getAttribute("data-status"), detail=await pre.innerText();
    assert.deepEqual(net,[]);assert.deepEqual(errors,[]);
    if(name==="ajv-runtime"){assert.equal(status,"fail",detail);assert.match(detail,/EvalError|unsafe-eval/);}
    else{assert.equal(status,"pass",detail);assert.equal(JSON.parse(detail).unprepared.outcomes.archive,7920);}
    console.log(JSON.stringify({name,status,chromium:b.version(),network:net.length,errors:errors.length,
      evidence:status==="fail"?detail:"all three scenarios and restore ran"}));
    await ctx.close();
  }
}finally {await b.close()}
