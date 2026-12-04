import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const [addr,deps,edge,screenshot,mode="demo"]=process.argv.slice(2);
const {chromium}=createRequire(resolve(deps,"package.json"))("playwright-core");
const browser=await chromium.launch({executablePath:edge,headless:true});
try{
  const page=await browser.newPage({viewport:{width:1024,height:800}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(addr);
  async function speak(env,quality,text){
    await page.selectOption("#env",env);await page.selectOption("#quality",quality);
    await page.fill("#text",text);
    const q=page.waitForResponse(r=>r.url().endsWith("/turn"),{timeout:240000});
    await page.getByRole("button",{name:"说给澪听"}).click();
    const r=await q,p=await r.json();
    assert.ok(r.ok(),p.error);assert.equal(p.delivery,"delivered",JSON.stringify(p));
    await page.waitForFunction(()=>!document.getElementById("send").disabled);
    return p;
  }
  const a=await speak("P","combo","我今天挺烦，你不用劝我，听我说完就好。");
  if(mode==="demo"){assert.equal(a.text,"嗯，你说。");assert.equal(a.route,"POLISH");assert.notEqual(a.raw,a.text);}
  const b=await speak("G","none","我收完东西就去睡了，晚安。");
  await page.locator("article").last().waitFor();
  assert.ok(!(await page.locator("#messages").textContent()).includes("我今天挺烦"));
  await page.selectOption("#env","P");await page.selectOption("#quality","combo");
  await page.locator("summary").first().click();
  await page.screenshot({path:screenshot});
  await page.setViewportSize({width:390,height:760});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({mode,p:a,g:b}));
}finally{await browser.close();}
