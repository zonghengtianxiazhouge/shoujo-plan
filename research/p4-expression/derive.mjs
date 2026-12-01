import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const source = '6efe93b30cdda057ad667fb7afdaf65688134e7c';
const src = process.env.P4_SOURCE ? pathToFileURL(process.env.P4_SOURCE.replace(/\/$/, '') + '/') : new URL('../../src/', import.meta.url);
const load = (path) => import(new URL(path, src));
const [{campusLife,campusStories}, {createStoryRegistry,startStoryWorld,storyView,restoreStoryWorld}, {knownBy,trace}, {lifeView,sendLifeInput}] = await Promise.all(
  ['content/story-lab.ts','story/runtime.ts','story/ledger.ts','life/runtime.ts'].map(load),
);
const start = Date.UTC(2026,11,7,7), seed=20261201, H=3600000;
const cuts = { opening:0, class:2, before_notice:25, after_notice:25.75, reviewed:50, before_bookstore:98, weekend:125 };
const text = {
 'notebook-lent':'我把笔记借给了同学。','notebook-overdue':'借走笔记的同学收到未及时归还的消息。', 'building-inspection':'校方做了校舍检查。',
 'other-private-reason':'校方因另一项未公开安排而使这节课取消。','class-canceled':'课程取消的通知已经发来。',
 'teacher-accepted':'在教室里，老师接受了我的说明。','teacher-warned':'在教室里，老师提醒了我。',
 'bookstore-promised':'我和同学约好去书店。','bookstore-visited':'我和同学已经一起去了书店。',
 'bookstore-declined':'同学得知书店邀约被拒绝。','bookstore-absent':'我没能按约去书店。',
};
const places={room:'自己的房间',classroom:'教室',shop:'商店',school:'学校',home:'家',town:'镇上'};
function make(hidden=false) {
 const life = campusLife(), options=campusStories();
 if(hidden){
   const d=options.daily.find(d=>d.key==='closure').definition;
   d.nodes.inspection.branches[0].tag='other-private-reason';
   d.nodes.inspection.branches[0].observations=[{actor:'friend',channel:'notified',tag:'other-private-reason'}];
 }
 const registry=createStoryRegistry(life,options);
 return {life,registry,e:startStoryWorld(registry,{startMs:start,seed})};
}
function snapshots(hidden=false) {
 const {life,e}=make(hidden);
 return Object.fromEntries(Object.entries(cuts).map(([name,h])=>{
   const now=start+h*H; e.advanceVirtual(now-e.nowMs);
   const st=storyView(e), actor='lead', p=lifeView(e,life).people.find(p=>p.id===actor);
   const claims=knownBy(st,actor,now).filter(r=>text[r.tag]).map(r=>({...r,text:text[r.tag]}));
   const global=st.facts.filter(f=>text[f.tag]).map(f=>({id:f.id,tag:f.tag,at:f.at,text:text[f.tag]}));
   const hiddenCause=st.facts.find(f=>f.tag==='class-canceled');
   const actorRecords=st.observations.filter(r=>r.observer===actor&&r.at<=now);
   const atFact=new Map(claims.map(c=>[actorRecords[Number(c.id.slice(2))]?.fact,c]));
   const latestDaily=st.reports.at(-1)?.characters[actor]?.map(c=>c.anchor)??[];
   // Only a presentation relationship declared here may leave the internal graph.
   // Both ends must be presently known. Never expose historical links via hidden intermediary.
   const annotated=new Set(['bookstore-promised>bookstore-visited','notebook-lent>teacher-accepted','notebook-lent>teacher-warned']);
   const edges=[];
   for(const f of st.facts){
     const head=atFact.get(f.id);
     if(!head) continue;
     for(const edge of f.causes){
       const tail=atFact.get(edge.id);
       if(tail&&annotated.has(tail.tag+'>'+head.tag)) edges.push({from:tail.id,to:head.id,kind:'同一可知经历的前后关系'});
     }
   }
   const self={clock:new Date(now).toISOString().slice(5,16).replace('T',' '), place:places[p.location]??(p.location??'正在路上'),
      doing:p.active.map(a=>life.actions[a.id]?.label??a.id), notebook:p.resources.notebook,
      tone:p.mood.immediate.ease>=58?'比平日放松，可自然说一句玩笑':'平和、略有戒心', friendRelation:st.relationships.lead?.friend>=7?'共同出门后熟络了一点':'还是普通同学'};
   return [name,{now, self, claims, global, latestDaily, edges, privilegedCause:hiddenCause?trace(st,hiddenCause.id,'causes').map(f=>f.tag):[]}];
 }));
}
const primary=snapshots(), alternate=snapshots(true);
assert.equal(primary.after_notice.claims.some(c=>c.tag==='class-canceled'),true);
assert.equal(primary.after_notice.claims.some(c=>c.tag==='building-inspection'||c.tag==='notebook-overdue'),false);
assert.equal(primary.reviewed.claims.some(c=>c.tag==='teacher-accepted'),true);
assert.equal(primary.weekend.claims.some(c=>c.tag==='bookstore-visited'),true);
assert.notDeepEqual(primary.after_notice.privilegedCause,alternate.after_notice.privilegedCause);
for (const cut of Object.keys(cuts)) for(const k of ['self','claims','edges','latestDaily']) assert.deepEqual(primary[cut][k],alternate[cut][k],cut+' '+k);

function passage(id){
 const {e,life,registry}=make();
 e.advanceVirtual(2*H);
 const before = e.snapshot(); // Intent guesses have no access to arbitrary P2/P3 command surface.
 const replay=restoreStoryWorld(registry,life,before);
 const action={type:'opportunity',actor:'lead',id};
 sendLifeInput(e,action); sendLifeInput(replay,action);
 assert.deepEqual(e.snapshot(),replay.snapshot());
 const self=lifeView(e,life).people.find(p=>p.id==='lead');
 return {id,active:self.active.map(a=>life.actions[a.id].label),result:self.decision?.chosen??null,detail:self.decision?.reason??null};
}
const settlement=[passage('hello'),passage('demand')];
writeFileSync(new URL('fixture.json',import.meta.url),JSON.stringify({source,start,seed,primary,alternate,settlement},null,2)+'\n');
