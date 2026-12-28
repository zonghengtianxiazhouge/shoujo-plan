// QA-only services. The shipping game always sees its actual settings and
// validates normally. Electron talks only to an ephemeral IPv4 loopback port;
// browser tests fulfil the exact probe in Playwright, even in offline mode.
import {createServer} from "node:http";
import assert from "node:assert/strict";

const model="entry-fixture",webBase="http://127.0.0.1:47814/v1";
export const webProbeURL=webBase+"/chat/completions";
function probe(body){
  return body?.model===model && body.messages?.length===2 &&
    body.messages.at(-1).content==='返回 {"ok":true}';
}
const reply=JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content:'{"ok":true}'}}]});

export async function entryServer(){
  const counts={probes:0,unexpected:0};
  const server=createServer(async(req,res)=>{
    res.setHeader("Content-Type","application/json");
    res.setHeader("Connection","close");
    try{
      let body="";
      for await(const part of req){body+=part;if(body.length>8192)throw Error();}
      if(req.method!=="POST"||req.url!=="/v1/chat/completions"||req.headers.authorization||
        !probe(JSON.parse(body)))throw Error();
      counts.probes++;
      if(service.unavailable){res.writeHead(503).end("{}");return;}
      res.end(reply);
    }catch{counts.unexpected++;res.writeHead(400).end("{}");}
  });
  await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
  const service={url:"http://127.0.0.1:"+server.address().port+"/v1",model,counts,unavailable:false,
    close:()=>new Promise(resolve=>server.close(resolve))};
  return service;
}
async function webService(page){
  const counts={probes:0,unexpected:0};
  const url=new URL(page.url());
  const match=url.protocol==="http:"&&url.host.startsWith("127.0.0.1:")?
    url.origin+"/model/provider?"+new URLSearchParams({target:webProbeURL}):webProbeURL;
  const handler=async route=>{
    const req=route.request();
    if(req.method()!=="POST"||req.headers().authorization||!probe(req.postDataJSON())){
      counts.unexpected++;await route.abort();return;
    }
    counts.probes++;
    await route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},contentType:"application/json",body:reply});
  };
  await page.route(match,handler);
  return {url:webBase,model,counts,close:()=>page.unroute(match,handler)};
}

// The program-only benchmark starts with no school enrollment. Select that
// configuration through the same title controls as a player, including Apply.
async function programOnlyTasks(page){
  const advanced=page.locator("#mc-advanced");
  const tasks=["autonomy","social","daily","growth"];
  let changed=false;
  for(const task of tasks){
    const box=page.locator("#task-"+task+"-enabled");
    if(!await box.isChecked())continue;
    for(const group of [advanced,page.locator("#task-"+task+"-group")])
      if(!await group.evaluate(el=>el.open))await group.locator(":scope > summary").click();
    await box.uncheck();
    changed=true;
  }
  if(changed){
    await page.locator("#mc-save").click();
    await page.locator("#mc-pending").waitFor({state:"hidden"});
  }
  for(const task of tasks)assert.equal(await page.locator("#task-"+task+"-enabled").isChecked(),false);
}

export async function enterTestTown(page,{walk=false,service,programOnly=false}={}){
  const title=page.locator("#town-start");
  await page.locator("#town-start:enabled").waitFor({timeout:90_000});
  if(walk){
    await page.locator(".town-walk-link").click();
    await page.locator("#town-walk[open]").waitFor();
    return false;
  }
  assert.equal(await page.locator(".entry-sheet").count(),1,"Missing title model verification card");
  assert.equal(await title.getAttribute("data-ready"),null,"Refusing an unexpected remembered model profile");
  await title.click();
  await page.locator(".entry-sheet").waitFor();
  assert.equal(await page.locator("#ordinary-provider").inputValue(),"","Refusing a non-empty model profile");
  const local=service??await (page.url().startsWith("shoujo:")?entryServer():webService(page));
  const before=local.counts?.probes;
  try{
    assert.match(local.url,/^http:\/\/127\.0\.0\.1:\d+\/v1$/);
    await page.locator("#ordinary-provider").selectOption("custom");
    await page.locator("#ordinary-base").fill(local.url);
    await page.locator("#ordinary-model").fill(local.model);
    if(programOnly)await programOnlyTasks(page);
    if(local.marker)await page.locator("#ordinary-key").fill(local.marker);
    await page.locator("#ordinary-connect").click();
    await page.locator(".evening-page,#page-heading").first()
      .or(page.locator(".entry-sheet #ordinary-status[data-error]")).first().waitFor({timeout:60_000});
    if(await page.locator(".entry-sheet #ordinary-status[data-error]").count())
      throw Error("Test service connection failed: "+await page.locator("#ordinary-status").innerText());
    if(before!==undefined)assert.deepEqual(local.counts,{probes:before+1,unexpected:0},"Expected one actual title verification");
    return true;
  }finally{if(!service)await local.close();}
}
