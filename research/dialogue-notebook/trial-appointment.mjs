// Isolated experiment only. No writes to the source snapshot, notebook or formal game.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
import {directNotebook} from './direct.mjs';import {localCompletion} from './local-model.mjs';
const [checkout,inputFile,out]=process.argv.slice(2);
const lib=p=>import(pathToFileURL(path.resolve(checkout,'src',p)).href);
const [{officialTown},{command},{BEGIN},{bindMioSession},{storyView}]=await Promise.all(['app/town-session.ts','interaction/runtime.ts','interaction/state.ts','app/mio-session.ts','story/runtime.ts'].map(lib));
const b=JSON.parse(fs.readFileSync(inputFile,'utf8')),last=b.turns.at(-1);
assert.equal(last.judgment.status,'done');
const ledger=new Map();
for(const t of b.turns){
 assert.equal(t.judgment?.status,'done','判定有缺口，不据此执行');
 for(const change of t.judgment.result.changes)ledger.set(change.id,change);
}
const changes=[...ledger.values()];
assert.equal(changes.length,1,'本次试验需要一个已确认的读书约定');
const item=changes[0],core=item.core;assert.equal(item.status,'已说定');
assert.ok(/读书|看书|阅读/.test(core.what)&&/学校图书馆|校图书馆/.test(core.where)&&core.start);
assert.deepEqual(core.conditions,[],'未处理的约束不能丢弃');assert.equal(new Set(item.evidence.map(x=>x.who)).size,2);
fs.mkdirSync(out);
const t=officialTown(),e=t.restore(b.snapshot),m=60000,at=e.nowMs,target=Date.parse(core.start.replace(' ','T')+':00Z');
const def=structuredClone(t.options.offers.read),offer=def.nodes.invite.offer,duration=t.config.life.actions[offer.action].minutes;
const offset=(target-at)/m;
assert.ok(Number.isInteger(offset)&&offset>=offer.earliest&&offset+duration<=def.nodes.meet.end);
def.id='trial-timebound-read';offer.earliest=offset;offer.latest=offset+duration;
// Only this test instance's registered reading offer is narrowed. Normal consent, calendar and travel checks remain.
t.options.offers.read=def;
const id='confirmed-read',chain='offer-'+id;
command(e,BEGIN,{id,actor:'lead',input:last.input,choice:{type:'offer',key:'read'}});
const session=bindMioSession(e,t);await session.drain();session.close();
const slot=storyView(e).active[chain]?.slot;
const iso=n=>new Date(n).toISOString().slice(0,16).replace('T',' ');
const evidence={agreement:item,scheduled:slot?{start:iso(slot.start),end:iso(slot.end),place:slot.place}:null};const persist=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(evidence,null,2));
persist();assert.equal(slot?.start,target,'没有按原时间订好，不改约');
let world=t.restore(e.snapshot());
world.advanceVirtual(target-1-world.nowMs);
const acts=()=>world.historyBetween(at,world.nowMs,new Set(['life.action'])).filter(h=>h.payload.origin===chain).map(h=>({at:iso(h.atMs),action:h.payload.action,phase:h.payload.phase,place:h.payload.place}));
assert.ok(!acts().some(h=>h.action===offer.action&&h.phase==='start'));
world.advanceVirtual(2);
evidence.atStart=acts();persist();
// Failure to attend is a measured outcome, not a reason to skip recall.
world.advanceVirtual((duration+5)*m);
evidence.afterReading=acts();evidence.facts=storyView(world).facts.filter(f=>f.chain===chain).map(f=>({at:iso(f.at),kind:f.kind,tag:f.tag,data:f.data??f.detail??f.payload}));persist();
evidence.honored=evidence.afterReading.some(h=>h.action===offer.action&&h.phase==='start'&&h.at===core.start)&&evidence.facts.some(f=>f.tag==='read-with-player-done');persist();
async function ask(input,field){
 const packet=(await directNotebook(lib,t,world)).prepare(input,b.turns),c={};
 const save=()=>fs.writeFileSync(path.join(out,field+'.json'),JSON.stringify(c,null,2));
 const result=await localCompletion(packet,c,save);c.result=result.text;save();evidence[field]={at:iso(world.nowMs),input,reply:result.text};persist();
 console.log(field,JSON.stringify(evidence[field]));
}
await ask('昨天咱们说的那个事,后来怎么样啦？几点的呀','after');
world=t.restore(world.snapshot());const next=Math.floor(target/86400000)*86400000+86400000+8*3600000;
world.advanceVirtual(next-world.nowMs);
// Independent recall probe without the answer to the previous probe in the chat history.
await ask('还记得咱们那次说去看书吗,约的是哪天几点呀？后来去了没','followingDay');
