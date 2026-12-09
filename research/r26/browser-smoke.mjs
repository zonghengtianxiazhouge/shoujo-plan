import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const [url,deps,edge,screenshot,mode="demo"]=process.argv.slice(2);
assert.ok(url&&deps&&edge&&screenshot);
const {chromium}=createRequire(resolve(deps,"package.json"))("playwright-core");
const browser=await chromium.launch({executablePath:edge,headless:true});
try{
  const page=await browser.newPage({viewport:{width:1030,height:850}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(m=>document.getElementById("meta").textContent.includes(m),mode==="demo"?"离线":"Luna");
  async function speak(arm,text){
    await page.selectOption("#arm",arm);
    await page.fill("#text",text);
    const wait=page.waitForResponse(r=>r.url().endsWith("/turn"),{timeout:300_000});
    await page.getByRole("button",{name:"说给澪听"}).click();
    const response=await wait,result=await response.json();
    assert.ok(response.ok(),JSON.stringify(result));return result;
  }
  const p=await speak("T1","我把水杯搁到另一边了。你那边还在忙吗？");
  assert.equal(p.status,"shadow_only",JSON.stringify([p.status,p.error]));
  assert.equal(p.text,null);
  await page.locator("article.shadow").first().waitFor();
  assert.match(await page.locator("article.shadow").first().textContent(),/未送达/u);
  const tomorrow=page.waitForResponse(r=>r.url().endsWith("/advance"));
  await page.getByRole("button",{name:"到明天"}).click();
  assert.ok((await tomorrow).ok());
  const p2=await speak("T1","回来啦。昨天我说把水杯搁到哪儿了？");
  assert.equal(p2.text,null);
  const a=await speak("A","不说那个了。你现在在忙吗？");
  assert.equal(a.status,"delivered",JSON.stringify([a.status,a.error]));
  await page.locator("article").first().waitFor();
  assert.match(await page.locator("article").first().textContent(),/澪：/u);
  await page.screenshot({path:screenshot});
  await page.setViewportSize({width:390,height:760});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({preview:p.status,second:p2.status,actual:a.status}));
}finally{await browser.close();}
