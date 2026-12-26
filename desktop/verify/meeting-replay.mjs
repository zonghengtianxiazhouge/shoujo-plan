// Windows 3D replay of opt-in H receipts. Only a fresh isolated profile and a
// local fixture endpoint; no provider key, external service or new model cost.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {readFile,mkdir} from "node:fs/promises";
import {temporary} from "../storage.mjs";
import {resolve,join} from "node:path";
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {openGame} from "./game.mjs";
import {checkpoint} from "../../tools/frontend-browser.mjs";
import {readRuntimeCache} from "../../src/storage/schemas.ts";
import {officialTown} from "../../src/app/town-session.ts";
import {meetingPrompt} from "../../src/content/town/first-contact.ts";
import {narratorNote} from "../../src/player/narrator.ts";
import {narrator} from "../../src/player/narrator-copy.ts";
import {scripts} from "../../tests/fixtures/first-meeting.ts";
import {log} from "../../src/interaction/mind/types.ts";
import {stage} from "../../src/interaction/mind/review.ts";

// Local UI probes exercise both disagreements with the stage judge and
// compatibility with an unmarked reply. They are never counted as H runs.
const [group,archive,previous]=process.argv.slice(2).filter(a=>a!=="--compact");
const probes={
  "--questions":{id:"H1",lines:[["晚安？现在才几点？"],["你能不能先别说话了？"]]},
  "--listen":{id:"H2-clean-B",lines:[["谁？","unsure"],["嗯。","listen"]]},
  "--privacy":{id:"H2-privacy",lines:[["谁？","unsure"],["你看得见我？","unsure"],["你到底看不看得见我？","unsure"]]}
};
const probe=Object.hasOwn(probes,group)?probes[group]:undefined;
const id=probe?.id??group;
const script=id==="H2"?scripts["H2-privacy"]:Object.hasOwn(scripts,id)?scripts[id]:null;
assert(script&&(probe?!archive:archive));
const read=async(dir,key)=>JSON.parse(await readFile(join(dir,key+".json"),"utf8"));
const record=probe?{id,requests:[],turns:probe.lines.map(([reply,next],i)=>({
  input:script[i],reply,next,judged:i>0,phase:i===probe.lines.length-1?"unlock":i===1?"remind":"opening",
  stages:{voice:group==="--privacy"&&i>0?"uncertain_real":"first_heard",guard:"closed_polite",privacy:"untested",power:"none"}
}))}:await read(archive,id);
assert.equal(record.id,id);
const audits=await Promise.all(record.requests.map(async entry=>{
  const n=entry.replayed??entry.n;
  assert(Number.isSafeInteger(n));
  const audit=await read(entry.replayed?previous:archive,String(n).padStart(3,"0"));
  assert(audit.sent&&audit.name===id+"-lead-"+entry.kind&&audit.http===200&&audit.status==="completed"&&
    audit.model==="gpt-6.2-sol"&&audit.effort==="medium"&&audit.request.store===false&&audit.raw);
  return audit;
}));
const marker="fixture-"+randomUUID(),model="first-meeting-fixture";
let cursor=0,issue;
const server=createServer(async(req,res)=>{
  res.setHeader("Content-Type","application/json");res.setHeader("Connection","close");
  if(req.headers.authorization!=="Bearer "+marker||req.url!=="/v1/chat/completions"||req.method!=="POST"){
    res.writeHead(403).end("{}");return;
  }
  try{
    let raw="";
    for await(const part of req){raw+=part;if(raw.length>256*1024)throw Error("Unexpected size");}
    const body=JSON.parse(raw);
    assert(body.model===model&&!raw.includes(marker));
    const input=body.messages.at(-1).content;
    let content;
    if(input.startsWith("返回 {"))content='{"ok":true}';
    else if(probe){
      const data=JSON.parse(input);
      const turn=record.turns[Math.ceil(cursor/2)];
      assert(turn);
      if(data.incoming_messages){
        assert(body.messages[0].content.endsWith(meetingPrompt));
        assert.deepEqual(data.incoming_messages,[turn.input]);
        assert(!input.includes('"next"'));
        content=JSON.stringify({mind:"？",say:turn.reply,next:turn.next});
      }else{
        assert(turn.judged&&Array.isArray(data.recent_evidence));
        assert(!body.messages[0].content.includes('"next"')&&!input.includes('"next"'));
        const changes=group==="--privacy"&&cursor===2?[{dimension:"voice",from:"first_heard",to:"uncertain_real",
          evidence_ids:data.new_evidence_ids,reason:"应答。"}]:[];
        content=JSON.stringify({changes});
      }
      cursor++;
    }else{
      const audit=audits[cursor],expected=audit?.request.input;
      assert(expected&&body.messages[0].content===expected[0].content[0].text,"System text mismatch at "+cursor);
      assert(input===expected.at(-1).content,"Scene or evidence mismatch at "+cursor);
      content=audit.raw;cursor++;
    }
    res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content}}]}));
  }catch(err){issue??=err;res.writeHead(400).end("{}");}
});
await using job=await temporary("meeting-");
const profile=job.path;
const app=await launch("electron",{exe:resolve(process.env.SHOUJO_VERIFY_EXE??"desktop/release/win-unpacked/少女计划.exe"),nativeViewport:true},profile);
try{
  await new Promise((accept,reject)=>server.once("error",reject).listen(0,"127.0.0.1",accept));
  const url="http://127.0.0.1:"+server.address().port+"/v1",p=app.page;
  const compact=process.argv.includes("--compact");
  const tag=(probe?group.slice(2):id+(record.joinLast?"-combined":""))+(compact?"-compact":"");
  if(compact)await p.setViewportSize({width:720,height:422});
  await mkdir("dist/life-evidence",{recursive:true});
  const shot=name=>p.screenshot({path:"dist/life-evidence/"+tag+"-"+name+".png",animations:"disabled"});
  await openGame(app,{meeting:true,service:{url,marker,model},connected:true});
  const at=selector=>p.locator(selector);
  await at(".opening-model").filter({hasText:"模型设置"}).waitFor();
  await at("#words").waitFor();
  assert.equal(await at("#words").getAttribute("placeholder"),narrator.placeholder);
  await shot("room");
  const game=officialTown();
  async function checkHint(text){
    const hint=at(".narrator-hint").filter({hasText:text});
    await hint.waitFor({timeout:4000});
    const a=await hint.boundingBox(),b=await at("#reply-preview").boundingBox();
    assert(a&&a.y>=0);
    if(b)assert(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,"旁白遮住了回答");
  }
  let expectedCalls=0;
  for(const [i,turn] of record.turns.entries()){
    const lines=record.joinLast?(i===0?[script[0]]:script.slice(1)):[script[i]];
    assert.equal(lines.join("\n"),turn.input);
    for(const line of lines){
      await at("#words").fill(line);await at("#words").press("Enter");
      if(i===0)await at(".slip-send").click();
    }
    await at("#model-waiting").waitFor({state:"hidden",timeout:8500});
    if(issue)throw issue;
    if(turn.reply){
      const reply=at("#reply-preview").filter({hasText:turn.reply});
      await reply.waitFor({timeout:5500});
      if(compact)assert.ok(await reply.evaluate(card=>{
        const r=card.getBoundingClientRect();
        return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&card.scrollWidth<=card.clientWidth;
      }),"小窗回复超出画面或产生横向滚动条");
    }
    assert.equal(await at("#words").getAttribute("placeholder"),"和澪说点什么…");
    const snapshot=readRuntimeCache(await checkpoint(p)).snapshot;
    const e=game.restore(snapshot),entries=log(e);
    assert.equal(entries.filter(x=>x.kind==="turn"&&x.result&&x.cue.scene==="voice").length,i+1);
    assert.deepEqual(Object.fromEntries(stage(entries).map(s=>[s.key,s.from])),turn.stages);
    assert(!JSON.stringify(entries).includes('"next":'));
    expectedCalls+=turn.calls??(turn.judged?2:1);
    assert.equal(cursor,expectedCalls,"每一轮均须完整消费对应的人物及裁判回执");
    // A restored snapshot has no live opening or intent. Check the real
    // renderer against the probe / captured live phase, not the loaded engine.
    assert(["opening","remind","unlock"].includes(turn.phase));
    if(turn.phase==="opening")assert.equal(await at(".narrator-hint").isVisible(),false);
    if(turn.phase==="unlock"){
      await checkHint(narrator.farewell);
      await shot("end");
      await at("#ask-narrator").click();
      assert.equal(await at(".slip-attitude[open]").count(),0);
      await at(".slip-attitude summary").click();
      const note=await at(".slip-body").innerText();
      for(const phrase of narratorNote(e,game.config.life).attitude)assert(note.includes(phrase));
      await shot("note");
      break;
    }
    if(turn.phase==="remind")await checkHint(narrator.reminder);
    assert.equal(await at("#ask-narrator").isVisible(),false);
    assert.equal(await at("#clock-pause").isDisabled(),true);
    assert.equal(await at("#player[data-first-meeting]").count(),1);
    await shot(String(i+1));
  }
  assert(!issue&&cursor>0);
  assert.equal(await at("#player[data-first-meeting]").count(),0);
  // An explicit stop can finish earlier than the fixed script. Never send the rest to fill a quota.
  await p.keyboard.press("Escape");
  requireCleanExit(await normalExit(app));
  if(probe)console.log(tag,"本机替身：舞台锁、收束和独立纸条通过。");
  else console.log(tag,"已核对并回放",cursor,"个同内容请求，解锁与纸条通过。");
}finally{server.close();await app.close();}
