import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";
import { TOWN_RUNTIME_KEY } from "../src/storage/town-format.ts";

// One isolated origin, two independent IndexedDB handles, no local HTTP
// service and no player profiles. The adapter is the actual browser bundle.
const origin="https://aoniwa-cache.invalid/";
const {outputFiles:[script]}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import {openTownCache,TownCacheConflict} from "./src/adapters/town-cache.ts";
    globalThis.connect=async key=>{globalThis.store=await openTownCache(key);return store.read();};
    globalThis.commit=async (text,expected)=>{
      try {
        if(expected===undefined)await store.write(text);
        else await store.compareAndWrite(expected,text);
        return "committed";
      } catch(error) {
        if(error instanceof TownCacheConflict)return "conflict";
        throw error;
      }
    };
  `},
  write:false,bundle:true,format:"iife"
});

const town=officialTown();
const opening=town.start(19,"aoniwa").snapshot();
function checkpoint(elapsed) {
  const world=town.restore(opening);
  world.advanceVirtual(elapsed);
  return writeRuntimeCache({snapshot:world.snapshot(),checkpointWallMs:elapsed});
}
const [start,first,second,third,fourth,fifth]=[0,1_000,20_000,40_000,60_000,120_000].map(checkpoint);

async function connect(tab) {
  return tab.evaluate(key=>globalThis.connect(key),TOWN_RUNTIME_KEY);
}
const save=(tab,text)=>tab.evaluate(value=>globalThis.commit(value),text);
const compare=(tab,expected,text)=>tab.evaluate(([base,next])=>globalThis.commit(next,base),[expected,text]);
async function verify(tab,local,durable) {
  const [own,latest]=await tab.evaluate(async()=>[store.read(),await store.readAuthority()]);
  assert.equal(own,local);
  assert.equal(latest,durable);
  if (latest!==null) {
    const {snapshot,checkpointWallMs}=readRuntimeCache(latest,true);
    assert.equal(town.restore(snapshot).nowMs,opening.world.nowMs+checkpointWallMs);
  }
}

const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const context=await browser.newContext({serviceWorkers:"block"});
  const errors=[];
  context.on("page",page=>page.on("pageerror",error=>errors.push(error.message)));
  await context.route("**/*",route=>route.request().url()===origin
    ? route.fulfill({contentType:"text/html",body:"<!doctype html><title>青庭本机进度隔离验收</title>"})
    : route.abort());
  async function tab(){
    const page=await context.newPage();
    await page.goto(origin);
    await page.addScriptTag({content:script.text});
    return page;
  }
  const [a,b]=await Promise.all([tab(),tab()]);
  assert.deepEqual(await Promise.all([connect(a),connect(b)]),[null,null]);
  assert.equal(await compare(a,null,start),"committed");
  assert.equal(await save(b,first),"conflict");
  await verify(b,null,start);
  await b.evaluate(()=>store.refresh());
  await verify(b,start,start);

  // Both pages depart from one checkpoint. Reading the newest receipt
  // cannot confer permission to replace it with this page's stale world.
  assert.equal(await save(a,first),"committed");
  await verify(b,start,first);
  assert.equal(await save(b,second),"conflict");
  assert.equal(await compare(b,start,second),"conflict");
  await verify(a,first,first);
  await verify(b,start,first);

  // Explicit recovery allows writing again. A queue must survive a rejected
  // request and preserve commit order within a page.
  await b.evaluate(()=>store.refresh());
  await verify(b,first,first);
  assert.equal(await compare(b,first,second),"committed");
  await b.evaluate(([x,y])=>Promise.all([store.write(x),store.write(y)]),[third,fourth]);
  await verify(a,first,fourth);
  assert.equal(await connect(a),fourth);

  // Even when the order of two distinct transactions is undetermined,
  // exactly one can replace this version. Reopening must see the winner.
  const outcomes=await Promise.all([compare(a,fourth,fifth),compare(b,fourth,third)]);
  assert.deepEqual([...outcomes].sort(),["committed","conflict"]);
  const winner=outcomes[0]==="committed"?fifth:third;
  for (const page of [a,b]) {
    await page.reload();
    await page.addScriptTag({content:script.text});
    assert.equal(await connect(page),winner);
    await verify(page,winner,winner);
  }
  await context.close();
  assert.deepEqual(errors,[]);
  console.log("同源双页：首次占槽、过期写入、只读核对、刷新恢复、排队、并发提交与重开读回通过。");
} finally {await browser.close();}
