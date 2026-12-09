import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const [url,root,edge,out,mode="demo"]=process.argv.slice(2);
assert.ok(url&&root&&edge&&out);
const require=createRequire(pathToFileURL(resolve(root,"package.json")));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:edge,headless:true});
try{
  const page=await browser.newPage({viewport:{width:1030,height:850},acceptDownloads:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(url);
  assert.match(await page.locator("#mode").textContent(),mode==="live"?/Luna/u:/离线/u);
  async function speak(text,arm){
    await page.selectOption("#arm",arm);await page.fill("#text",text);
    const wait=page.waitForResponse(r=>r.url().endsWith("/speak"),{timeout:300_000});
    await page.getByRole("button",{name:"说给澪听"}).click();
    const req=await wait,result=await req.json();assert.ok(req.ok(),JSON.stringify(result));
    await page.waitForFunction(()=>document.querySelector("#text").value==="",{},{timeout:300_000});
    return result;
  }
  const c=await speak("我今天把稿子念了两遍，第二遍才像在跟人说话。","C");
  assert.equal(c.actualText,null);
  assert.equal(c.status,"shadow_only",JSON.stringify(c.error));
  assert.ok(c.candidate);
  await page.getByText("候选：",{exact:false}).first().waitFor();
  const a=await speak("先不念了，你手上还忙着吗？","A");
  assert.equal(a.status,"delivered",JSON.stringify(a.error));
  assert.ok(a.actualText);
  const save=page.waitForEvent("download");
  await page.getByRole("button",{name:"下载手动存档"}).click();
  const download=await save,path=await download.path();
  assert.equal(JSON.parse(await readFile(path,"utf8")).version,"r25b-save.1");
  await page.locator("#file").setInputFiles(path);
  await page.waitForFunction(()=>document.querySelectorAll(".turn").length===2);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:out,fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log(JSON.stringify({c:c.status,a:a.status,previewChecks:c.shadow.status,actualMs:a.firstVisibleMs}));
}finally{await browser.close();}
