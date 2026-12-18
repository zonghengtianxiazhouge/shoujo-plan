// Offline panel contract test. The adapter below is deliberately a fixture, not a world playtest.
import assert from "node:assert/strict";
import {playerCSS} from "./player-theme.mjs";
import {build} from "esbuild";
import {chromium} from "playwright-core";

const {outputFiles:[bundle]}=await build({bundle:true,write:false,format:"iife",platform:"browser",
  stdin:{resolveDir:process.cwd(),contents:`
import {createPowerPanel} from "./src/player/power-panel.ts";
const state={modern:true,rain:false,grantCoins:false,opportunity:false,oracle:false,passage:false,coins:82,last:""};
const opts={weatherTarget:"公园",gifts:[{id:"cny",label:"人民币",max:100},{id:"book",label:"推理小说",max:2}],
  places:[{id:"shop",label:"书店"},{id:"park",label:"公园"}],durations:[60,180,360]};
const log=[];
const game={powers:()=>state,powerOptions:()=>opts,direct:v=>{log.push(v);return "旧操作已结算";},
  wish:v=>{log.push({wish:v});return "神谕待结算";},
  performPower:v=>{log.push(v);return {text:"实际回执",speaker:"观察",accepted:true};}};
const world={game,busy:false,ended:false,catchingUp:false,transparent:false,async interact(fn){return await fn(game);}};
const panel=createPowerPanel(world,()=>panel.refresh());document.querySelector("main").append(panel.node);
document.querySelector("#open").onclick=()=>panel.open();Object.assign(window,{fixture:{world,state,opts,log,panel}});
` }});
const css=await playerCSS();
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try{
  for(const size of [{width:1200,height:800},{width:320,height:690}]){
    const ctx=await browser.newContext({viewport:size,offline:true});const page=await ctx.newPage();
    const errors=[];page.on("pageerror",err=>errors.push(err.message));
    await page.setContent('<html data-text-shell><style>'+css+'</style><main id="player" class="text-shell scene-first"><button id="open">打开</button></main></html>');
    await page.addScriptTag({content:bundle.text});const q=id=>page.locator("#"+id);
    const mutate=(fn,arg)=>page.evaluate(fn,arg);
    const state=(data)=>mutate(o=>{Object.assign(window.fixture.state,o);window.fixture.panel.refresh();},data);
    const log=()=>mutate(()=>window.fixture.log);
    await q("open").focus();await page.keyboard.press("Enter");
    assert.equal(await q("panel").isVisible(),true);
    assert.equal(await page.locator(".divine-menu [data-power]:visible").count(),4);
    for(const name of ["weather","gift","passage","oracle","weather"]){
      await q("tab-"+name).click();
      assert.ok(await q("power-"+name).isVisible());
      assert.equal(await page.locator(".power-card:visible").count(),1);
      assert.equal(await q(name+"-lock").innerText(),"尚未觉醒");
      assert.ok(!await q(name+"-controls").isVisible());
    }
    assert.equal(await page.locator(".power-controls:visible").count(),0);
    assert.equal(await q("holdings").textContent(),"");

    await state({rain:true});assert.equal(await q("oracle-controls").isVisible(),false);
    await q("call-rain").click();await q("call-clear").click();await q("release-rain").click();
    assert.deepEqual((await log()).map(o=>o.weather),["rain","clear","release"]);
    await mutate(()=>{window.fixture.opts.weatherTarget=null;window.fixture.panel.refresh();});
    assert.equal(await q("call-rain").isDisabled(),true);assert.match(await q("weather-target").innerText(),/到达/);
    await state({grantCoins:true,passage:true});
    await q("tab-gift").click();await q("give-coins").click();await q("gift-custom").locator("summary").click();
    await q("gift-key").selectOption("book");await q("gift-quantity").fill("3");
    assert.equal(await q("give-selected").isDisabled(),true);assert.match(await q("gift-hint").innerText(),/减少数量/);
    await q("gift-quantity").fill("1.5");assert.equal(await q("give-selected").isDisabled(),true);
    await q("gift-quantity").fill("2");await mutate(()=>window.fixture.panel.refresh());
    assert.equal(await q("gift-quantity").evaluate(el=>el===document.activeElement),true);
    await q("give-selected").click();
    await q("tab-passage").click();await q("passage-place").selectOption("park");await q("passage-action").selectOption("close");
    await q("passage-duration").selectOption("180");await q("apply-passage").focus();await page.keyboard.press("Enter");
    assert.deepEqual((await log()).slice(-3),[{kind:"gift",key:"cny",quantity:60},{kind:"gift",key:"book",quantity:2},
      {kind:"passage",place:"park",closed:true,durationMinutes:180}]);
    assert.equal(await q("panel-note").innerText(),"实际回执");
    await mutate(()=>{window.fixture.opts.places.pop();window.fixture.panel.refresh();});
    assert.equal(await q("apply-passage").isDisabled(),true);
    await state({oracle:true});await q("tab-oracle").click();await q("wish-text").fill("  ");
    assert.equal(await q("wish-form").locator("button").isDisabled(),true);
    await q("wish-text").fill("愿她认识一个新朋友");await q("wish-form").locator("button").click();
    assert.deepEqual((await log()).at(-1),{wish:"愿她认识一个新朋友"});
    assert.equal(await q("panel-note").innerText(),"神谕待结算");
    await mutate(()=>{window.fixture.world.catchingUp=true;window.fixture.panel.refresh();});
    assert.equal(await q("wish-form").locator("button").isDisabled(),true);
    assert.equal(await q("give-coins").isDisabled(),true);
    await mutate(()=>{window.fixture.world.catchingUp=false;window.fixture.world.transparent=true;window.fixture.panel.refresh();});
    assert.match(await q("holdings").innerText(),/82/);
    const fits=await q("panel").evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
      [...el.querySelectorAll("button,input,select,textarea")].filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().right<=el.getBoundingClientRect().right));
    assert.equal(fits,true,"Panel must not overflow horizontally");
    await page.keyboard.press("Escape");assert.equal(await q("panel").isVisible(),false);
    assert.equal(await q("open").evaluate(el=>el===document.activeElement),true);

    await state({modern:false,oracle:undefined});
    await q("open").click();assert.equal(await q("oracle-controls").isVisible(),true);
    assert.equal(await q("tab-passage").isVisible(),false);await q("tab-weather").click();assert.equal(await q("call-clear").isVisible(),false);
    await q("call-rain").click();await q("tab-gift").click();await q("give-coins").click();assert.deepEqual((await log()).slice(-2),["rain","coins"]);
    assert.deepEqual(errors,[]);await ctx.close();
    console.log(size.width+"px: locked/awakened, controls, quantities, receipt, focus, overflow, legacy OK");
  }
}finally{await browser.close();}
