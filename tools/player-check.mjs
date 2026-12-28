import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createFixture, go, hitClick } from "./frontend-browser.mjs";
import { join } from "node:path";

export const uiEvidence=(...parts)=>join(process.env.SHOUJO_UI_OUT||"dist",...parts);

/** Every contract opens the actual title. Only the exact title probe is
 * fulfilled by the page route; all other network requests are failures. */
export async function inspectPlayer(inspect, options={}) {
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  const errors=[],network=[];
  async function session(extra={}){
    const context=await browser.newContext({
      offline:true,acceptDownloads:true,viewport:{width:1440,height:900},
      timezoneId:"Asia/Shanghai",reducedMotion:"reduce",...options,...extra,
    });
    context.on("page",page=>page.on("pageerror",error=>errors.push(error.stack??error.message)));
    await context.route(/^https?:/,route=>{network.push(route.request().url());return route.abort();});
    return context;
  }
  try{
    await inspect(await session(),session);
    assert.deepEqual(network,[],"Unexpected external requests");
    assert.deepEqual(errors,[],"Uncaught renderer errors");
  }finally{await browser.close();}
}

export async function pausedTown(context) {
  const page=await createFixture(context);
  await go(page,"observe");
  const pause=page.locator("#clock-pause");
  if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
  await page.locator("#clock-pause[aria-pressed=true]").waitFor();
  return page;
}

export async function singleFrame(page,route){
  const owner=route==="observe"?"player":route==="power"?"panel":"scene-sheet";
  assert.equal(await page.locator("#player").getAttribute("data-page"),route);
  assert.equal(await page.locator("#wind-frame").count(),1);
  assert.equal(await page.locator("#wind-frame").evaluate(el=>el.parentElement.id),owner);
  assert.equal(await page.locator("#page-observe").evaluate(el=>el.inert),route!=="observe");
  assert.deepEqual(await page.locator("dialog:modal").evaluateAll(nodes=>nodes.map(n=>n.id)),route==="observe"?[]:[owner]);
  if(owner==="scene-sheet"){
    assert.deepEqual(await page.locator("#page-host > .shell-page").evaluateAll(pages=>pages.filter(p=>!p.hidden).map(p=>p.id)),["page-"+route]);
    assert.equal(await page.locator("#page-host > .shell-page").evaluateAll(pages=>
      pages.every(p=>p.inert===p.hidden && (p.getAttribute("aria-hidden")==="true")===p.hidden)),true);
  }
}
