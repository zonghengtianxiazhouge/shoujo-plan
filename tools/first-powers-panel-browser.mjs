import assert from "node:assert/strict";
import { build } from "esbuild";
import { playerCSS } from "./player-theme.mjs";
import { inspectPlayer } from "./player-check.mjs";

// An isolated panel port lets a selected place disappear while its form is
// focused. The world test exercises real grants, receipts and saved effects.
const {outputFiles:[script]}=await build({
  bundle:true,write:false,platform:"browser",loader:{".html":"text"},
  stdin:{resolveDir:process.cwd(),contents:`
    import { createPowerPanel } from "./src/player/power-panel.ts";
    import { sceneFrame } from "./src/player/scene-frame.ts";
    import { windFrame } from "./src/player/wind-frame.ts";
    const root=document.querySelector("#player");
    root.innerHTML=sceneFrame();
    const wind=windFrame(root,()=>{});
    const view={time:Date.UTC(2026,11,6,18),weatherLabel:"晴"};
    const grants={rain:true,grantCoins:false,passage:false,oracle:false,coins:82,last:""};
    const choices={weatherTarget:"公园",manualWeather:false,
      gifts:[{id:"cny",label:"人民币",max:90},{id:"book",label:"推理小说",max:2}],
      places:[{id:"shop",label:"书店"},{id:"park",label:"公园"}],durations:[60,180,360]};
    const events=[];
    const game={powers:()=>grants,powerOptions:()=>choices,
      performPower:op=>{events.push(op);return {accepted:true,text:"已提交"};},
      wish:text=>{events.push({wish:text});return "处理中";}};
    const world={busy:false,ended:false,transparent:false,mioView:()=>view,game,interact:fn=>fn(game)};
    function redraw(){wind.refresh(view,"公园",false);panel.refresh();}
    const panel=createPowerPanel(world,redraw,undefined,()=>{
      wind.home();panel.node.close();root.dataset.page="observe";redraw();
    });
    root.append(panel.node);
    root.querySelector("#power").onclick=()=>{
      wind.select(panel.node,"power");root.dataset.page="power";panel.open();redraw();
    };
    window.panelPort={
      change({grant,options,flags}){
        Object.assign(grants,grant);Object.assign(choices,options);Object.assign(world,flags);redraw();
      },events
    };
    redraw();
  `},
});
const style=await playerCSS();
await inspectPlayer(async context=>{
  for(const width of [1200,320]){
    const page=await context.newPage();
    await page.setViewportSize({width,height:width===320?690:800});
    await page.setContent(`<!doctype html><html data-text-shell><style>${style}</style><main id="player" class="text-shell scene-first" data-page="observe"></main></html>`);
    await page.addScriptTag({content:script.text});
    const id=name=>page.locator("#"+name);
    const change=patch=>page.evaluate(patch=>window.panelPort.change(patch),patch);
    const events=()=>page.evaluate(()=>window.panelPort.events);
    await id("power").press("Enter");
    await page.locator("#panel:modal #wind-nav").waitFor();
    assert.equal(await page.locator("[data-power]:visible").count(),4);
    for(const name of ["gift","passage","oracle"]){
      await id("tab-"+name).click();
      assert.equal(await id(name+"-lock").innerText(),"尚未觉醒");
      assert.equal(await id(name+"-controls").isVisible(),false);
      assert.equal(await page.locator(".power-card:visible").count(),1);
    }
    await id("tab-weather").click();
    assert.equal(await id("release-rain").isVisible(),false);
    await change({options:{weatherTarget:null}});
    assert.match(await id("weather-target").innerText(),/到达/);
    assert.ok(await id("call-rain").isDisabled());
    await change({grant:{grantCoins:true,passage:true}});
    await id("tab-gift").click();
    await page.locator("#gift-custom summary").click();
    await id("gift-key").selectOption("book");
    for(const n of ["3","0","1.5"]){
      await id("gift-quantity").fill(n);
      assert.ok(await id("give-selected").isDisabled());
      if(n==="3")assert.match(await id("gift-hint").innerText(),/减少数量/);
    }
    await id("gift-quantity").fill("2");
    await change({flags:{transparent:true}});
    assert.ok(await id("gift-quantity").evaluate(el=>document.activeElement===el));
    assert.match(await id("holdings").textContent(),/82/);
    await id("give-selected").click();
    await id("tab-passage").click();
    await id("passage-place").selectOption("park");
    await id("passage-duration").selectOption("180");
    await change({options:{places:[{id:"shop",label:"书店"}]}});
    assert.equal(await id("passage-place").inputValue(),"");
    assert.ok(await id("apply-passage").isDisabled(),"A vanished selection must not choose another place");
    await id("passage-place").selectOption("shop");
    await id("passage-action").selectOption("close");
    await id("apply-passage").press("Enter");
    await id("tab-oracle").click();
    assert.equal(await id("oracle-controls").isVisible(),false);
    await change({grant:{oracle:true},flags:{transparent:false}});
    assert.equal(await id("holdings").textContent(),"");
    const send=page.locator("#wish-form button");
    await id("wish-text").fill("   ");assert.ok(await send.isDisabled());
    await id("wish-text").fill("给澪 20 元");
    await change({flags:{busy:true}});
    assert.ok(await send.isDisabled());assert.ok(await id("give-coins").isDisabled());
    await change({flags:{busy:false}});
    await send.click();
    assert.deepEqual(await events(),[
      {kind:"gift",key:"book",quantity:2},
      {kind:"passage",place:"shop",closed:true,durationMinutes:180},
      {wish:"给澪 20 元"},
    ]);
    assert.equal(await id("panel-note").innerText(),"处理中");
    assert.deepEqual(await id("panel").evaluate(panel=>[...panel.querySelectorAll("button,input,textarea,select")]
      .filter(el=>el.getClientRects().length&&(el.getBoundingClientRect().left< -1||el.getBoundingClientRect().right>innerWidth+1)).map(el=>el.id)),[]);
    await page.keyboard.press("Escape");
    await id("panel").waitFor({state:"hidden"});
    assert.equal(await page.locator("#player > #wind-frame").count(),1);
    await page.close();
  }
  await context.close();
});
console.log("权能面板：两尺寸下权限独立，物品上限、失效目标、忙碌状态和余额隐私均有效。");
