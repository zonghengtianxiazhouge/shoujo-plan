import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const [addr,deps,edge,screenshot,mode="demo"]=process.argv.slice(2);
assert.ok(addr&&deps&&edge&&screenshot);
const {chromium}=createRequire(resolve(deps,"package.json"))("playwright-core");
const browser=await chromium.launch({executablePath:edge,headless:true});
try{
  const page=await browser.newPage({viewport:{width:1024,height:800}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(addr);
  async function send(env,text){
    await page.selectOption("#env",env);
    await page.fill("#text",text);
    const waiting=page.waitForResponse(r=>r.url().endsWith("/turn"),{timeout:240000});
    await page.getByRole("button",{name:"说给澪听"}).click();
    const res=await waiting,data=await res.json();
    assert.ok(res.ok()&&!data.error,data.error);
    await page.waitForFunction(()=>!document.getElementById("send").disabled);
    return data;
  }
  const intro=await send("G","我把台灯挪到桌角了。你能看到我手上这一小张纸吗？");
  assert.equal(intro.rows.length,2);assert.equal(intro.candidate.kind,"speech");
  const waiting=page.waitForResponse(r=>r.url().endsWith("/tomorrow"));
  await page.getByRole("button",{name:"到明天"}).click();
  assert.ok((await waiting).ok());
  const follow=await send("G","昨天我说把台灯挪到哪儿来着？");
  assert.equal(follow.rows.length,4);
  assert.ok(follow.rows[2].at>follow.rows[0].at+86400000);
  const p=await send("P","我把袜子收进抽屉了，今天先这样吧。");
  assert.equal(p.rows.length,2);assert.ok(!p.rows.some(r=>r.text.includes("台灯")));
  await page.selectOption("#env","G");await page.locator("article").nth(3).waitFor();
  await page.screenshot({path:screenshot});
  await page.setViewportSize({width:390,height:760});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({mode,previewG:intro.candidate.text,nextDay:follow.candidate?.text??null,previewP:p.candidate.text}));
}finally{await browser.close();}
