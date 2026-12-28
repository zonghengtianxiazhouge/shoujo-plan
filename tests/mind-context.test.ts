import assert from "node:assert/strict";
import test from "node:test";
import { view,characterFrame } from "../src/adapters/mind-runner.ts";
import { openingMind } from "../src/content/town/mind-opening.ts";
import { characterSystem,mio,reviewSystem,growthSystem,mioThawedVoice,mioPrivacySample,rhythmHint } from "../src/content/town/mind-prompts.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { personal,moods,surroundings } from "../src/interaction/mind/memory.ts";
import { candidates } from "../src/interaction/mind/opportunities.ts";
import { turnResult,lookup } from "../src/interaction/mind/protocol.ts";
import { nightly } from "../src/interaction/mind/review.ts";
import { progress,sceneContext } from "../src/interaction/mind/scene.ts";
import { type Source,type Cue,type Entry,type PersonId } from "../src/interaction/mind/types.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { HOUR } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town } from "./fixtures/lived-stories.ts";
import { given } from "./fixtures/mind-facts.ts";
import { arrive,life,ordinary,own,reload,voice } from "./fixtures/mind-session.ts";

const classmates=["chinatsu","rina","shiori"] as const;
const meet=(actor:PersonId,peer:PersonId):Cue=>({actor,peer,key:"hello",scene:"peer",reason:"遇见了"});
const classroom=()=>arrive(at(7,7,53));

test("四人的开局卡和私聊分别追到本人的观察，伙伴、独处和声音用不同的语感与权限",()=>{
  const e=town.start(),r=view(e),story=storyView(e);
  assert.equal(e.nowMs,at(6,18));
  assert.equal(mio.split("对方：").length-1,6);
  assert.doesNotMatch(mio,/管家太明显|什么面|打印机/);
  const sample={lead:/没听见或没答应/,chinatsu:/卡壳、含糊/,rina:/随口带刺/,shiori:/没见过原话，不传/};
  for(const actor of ["lead",...classmates] as const){
    const sources=own(e,actor),pool=personal([],actor,e.nowMs);
    assert.equal(pool.friends.size,3);
    assert.ok(openingMind[actor].background.length&&pool.concerns.length);
    const cards=sources.filter(s=>s.kind==="card");
    assert.equal(cards.length,{lead:9,chinatsu:4,rina:2,shiori:1}[actor]);
    for(const card of cards){
      const observer=story.observations.find(o=>o.id===card.id);
      assert.deepEqual([observer?.observer,observer?.fact],[actor,card.source_ids?.[0]]);
    }
    const recall=lookup({tool:"recall_memory",query:"收拾烂摊子",days_back:60},sources,e.nowMs);
    assert.equal(recall.status==="ok"&&recall.records.some(x=>x.text.includes("我也会累啊")),actor==="lead"||actor==="chinatsu");
    assert.match(characterSystem(actor,"peer"),sample[actor]);
    for(const scene of ["peer","solo"] as const){
      const text=characterSystem(actor,scene,"",false,true,{privacyKnown:true});
      assert.doesNotMatch(text,/开局语感样本|松下来之后的语感样本|我就盯着你写作业|那道声音|听见玩家/);
    }
    if(actor==="lead")continue;
    const f=characterFrame(r,life,{...meet(actor,"lead"),incoming:["玩家私话"]});
    const payload=JSON.stringify([f,nightly(actor,Math.floor(e.nowMs/DAY_MS),[],sources),reviewSystem,growthSystem]);
    assert.doesNotMatch(payload,/玩家私话|对声音的认识|被看见|神权|神明|无形|那道声音|1000|一千块|实时余额|父母离婚/);
    if(actor!=="chinatsu")assert.doesNotMatch(payload,/旧公寓|我也会累啊|房租/);
    assert.throws(()=>characterSystem(actor,"voice"));
  }
  const first=characterFrame(r,life,{...voice,incoming:["想看推理小说吗？"]});
  assert.ok(first.data.初次来话);
  assert.doesNotMatch(JSON.stringify(first),/他能看见你|被看见|他是神明|超能力|愧疚|确实心虚|参与转发/);
  assert.equal(first.data.心底底色.length,0);
  assert.ok(!first.system.includes(mioThawedVoice));
});

test("隐私和解冻用当前阶段的样本，声音不含同学协议或日程",()=>{
  const dialogue=characterSystem("lead","voice");
  assert.ok(dialogue.startsWith(mio)&&!dialogue.includes(mioPrivacySample));
  assert.doesNotMatch(dialogue,/我就盯着你写作业|你能看见|能不能看见|我电脑上|一句两句就行|beat|volume/);
  assert.match(dialogue,/零碎念头.*直接留空沉默/);
  assert.match(dialogue,/来历和能力只凭亲身经历/);
  assert.ok(characterSystem("lead","voice","",false,false,{privacyKnown:true}).startsWith(mio+mioPrivacySample));
  for(const privacyKnown of [true,false]){
    const thawed=characterSystem("lead","voice","",false,true,{privacyKnown});
    assert.ok(thawed.includes(mioThawedVoice));
    assert.doesNotMatch(thawed,/开局语感样本|我就盯着你写作业/);
  }
  assert.match(characterSystem("lead","solo","",false,false,{heard:true}),/那道声音/);
  assert.doesNotMatch(characterSystem("lead","solo"),/beat|volume/);
  const peers=characterSystem("lead","peer");
  assert.ok(peers.startsWith(mio.split("【开局语感样本")[0]!.trim()));
  assert.match(peers,/她没听见或没答应，就还没约好[\s\S]*beat.*volume/);
  const e=arrive(at(9,7,50)),peer=meet("lead","shiori");
  const lunch=()=>candidates(view(e),life,peer,[]).some(o=>o.offer?.place==="canteen");
  assert.ok(lunch());
  given(e,"shared-notes");
  const a=characterFrame(view(e),life,{...voice,incoming:["前天千夏到底怎么回你的来着？"]}),b=characterFrame(view(e),life,peer);
  assert.doesNotMatch(JSON.stringify(a.data),/plan_solo/);
  assert.ok(!Object.hasOwn(b.data,"对声音的认识"));
  assert.deepEqual(b.data.candidates.map(x=>x.candidateId).sort(),["send_invite_browse-books","send_invite_library-read","send_invite_lunch-seat","send_invite_riverside"]);
  sendLifeInput(e,{type:"environment",place:"canteen",closed:true});
  assert.equal(lunch(),false);
});

test("四字段拒绝旁白和越权值，真沉默保留念头并打断三次重复节奏",()=>{
  const cue={...voice,incoming:["是我"]};
  for(const raw of [{...ordinary,mind:"（抬头）"},{...ordinary,say:"我就是个NPC。"},{...ordinary,edit:{}},
    {...ordinary,mood:{delta:99,feeling:"好",about:"小事",intensity:"high"}}])assert.throws(()=>turnResult(raw,cue));
  const silent=turnResult({mind:"又来",say:"",mood:null,do:null},cue);
  assert.deepEqual([silent.say,silent.mind],["","又来"]);
  const twice=["听得见。谁啊？","不用特地来。明晚也不一定有空。"];
  assert.equal(rhythmHint(twice),undefined);
  assert.ok(rhythmHint([...twice,"没等。你谁啊"]));
  for(const s of [silent.say,"哦","你还没说你是谁呢？","我？哪有！你别乱说。"])
    assert.equal(rhythmHint([...twice,s]),undefined);
});

test("短时情绪最多三条，现实困境过夜退到背景，签字不等于解除危机",()=>{
  const cue={...voice,incoming:["是我"]};
  const atMs=at(7,10);
  const notes:Entry[]=(["high","high","medium","light"] as const).map((intensity,i)=>({
    kind:"turn",v:3,id:String(i),at:atMs,timeline:"t",actor:"lead",place:"room",cue,
    result:turnResult({...ordinary,mood:{feeling:"别扭",about:"小事",delta:-1,intensity}},cue)}));
  const read=(ms:number)=>moods(notes,"lead",atMs+ms,[]);
  assert.equal(read(0).length,3);assert.ok(!read(2*HOUR).some(e=>e.intensity==="light"));
  assert.deepEqual(read(6*HOUR).map(x=>x.intensity),["high","high"]);assert.equal(read(14*HOUR).length,0);
  const trouble:Source={id:"fact",at:atMs,text:"小组落单",kind:"event",channel:"lived",tag:"campus-incident"};
  assert.equal(moods([],"lead",at(8,10),[trouble])[0]?.layer,"background");
  assert.equal(moods([],"lead",at(8,10),[trouble,{...trouble,id:"end",tag:"work-split-signed"}]).length,1);
  assert.equal(moods([],"lead",at(8,10),[trouble,{...trouble,id:"end",tag:"campus-safe"}]).length,0);

  const e=town.start(),later=e.nowMs+DAY_MS;
  given(e,"campus-incident");
  const stuck=()=>moods([],"lead",later,own(e)).some(x=>x.feeling==="有点难堪");
  assert.ok(stuck());
  given(e,"class-peer-held","budget-week-family","study-independent");
  const story=storyView(e),projection=own(e),peer=own(e,"chinatsu");
  for(const tag of ["campus-safe","budget-steady","studies-steady"]){
    assert.equal(projection.filter(x=>x.tag===tag).length,1);
    assert.ok(!peer.some(x=>x.tag===tag));
    assert.ok(progress(story,e.nowMs,"lead").tags.has(tag));
    assert.ok(!story.facts.some(f=>f.tag===tag));
  }
  assert.equal(stuck(),false);
  assert.deepEqual(own(reload(e)),projection);
});

test("同一教室三种视角，亲历只改变本人的处境",()=>{
  const e=classroom();
  const frame=(a:PersonId,b:PersonId)=>characterFrame(view(e),life,meet(a,b)).data;
  const mio=frame("lead","chinatsu"),chi=frame("chinatsu","lead"),rina=frame("rina","lead");
  for(const [context,words] of [[mio,/千夏和莉奈都在/],[chi,/莉奈就在旁边/],[rina,/千夏也在/]] as const)
    assert.match(context.在场感受!,words);
  assert.doesNotMatch(JSON.stringify(mio),/愧疚|心虚|不觉得自己欠/);
  assert.ok(mio.心底底色.length>0&&mio.心底底色.length<=2);
  const env=surroundings(view(e),life,"chinatsu");
  const alone=sceneContext(meet("chinatsu","lead"),{...env,site:"park",nearby:["lead"],frame:{...env.frame,旁人:undefined}},
    progress(storyView(e),e.nowMs));
  assert.match(alone.encounter!,/愧疚/);
  given(e,"work-split-signed");
  assert.match(frame("lead","rina").在场感受!,/各自写清/);
  assert.match(frame("lead","rina").地点感受!,/下课/);
  given(e,"campus-safe");
  assert.equal(frame("lead","rina").地点感受,undefined);

  assert.equal(progress(storyView(e),e.nowMs,"chinatsu").safe,false);
  const other=classroom(),friend=()=>characterFrame(view(other),life,meet("chinatsu","lead"));
  const initial=friend();
  given(other,"campus-safe","friend-distance-kept");
  assert.deepEqual(friend().data,initial.data);
  assert.equal(friend().system,initial.system);
  const after=characterFrame(view(other),life,meet("lead","rina")).data;
  given(other,"friend-heard");
  assert.doesNotMatch(friend().system,/卡壳、含糊|躲开她的目光/);
  assert.match(after.在场感受!,/普通同学/);
  assert.match(after.在场感受!,/小组分工/);
  assert.doesNotMatch(after.心底底色.join(""),/发空|压抑/);
  const worries=()=>characterFrame(view(other),life,{...voice,incoming:["生活费和考试呢？"]}).data.心底底色;
  assert.equal(worries().length,2);
  given(other,"budget-steady","studies-steady");
  assert.deepEqual(worries(),[]);
});
