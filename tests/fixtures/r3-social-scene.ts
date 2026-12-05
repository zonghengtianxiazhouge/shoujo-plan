import assert from "node:assert/strict";
import { officialTown } from "../../src/app/town-session.ts";
import { json } from "../../src/core/json.ts";
import { freezeDossier,validDossier } from "../../src/interaction/actor-dossier.ts";
import { stateOf } from "../../src/interaction/state.ts";
import { holdVenue,lifeActor,reconsiderLife } from "../../src/life/runtime.ts";
import { MINUTE } from "../../src/life/types.ts";
import { localLifeMechanisms, localMindKey } from "../../src/r3/local-life.ts";
import type { LocalMind } from "../../src/r3/local-life.ts";
import { socialTags } from "../../src/r3/local-social.ts";
import { STORY,storyView } from "../../src/story/runtime.ts";
import type { StoryState } from "../../src/story/types.ts";

type RecallMode="active"|"same_wake";
type SocialFixture=false|true|"rebooking";
export const townFixture=(revisions:SocialFixture=false,memory?:RecallMode,corrections=true)=>officialTown({rSeriesLife:localLifeMechanisms,
  rSeriesSocial:revisions==="rebooking"?"rebooking":revisions?"revisions":true,
  rSeriesAppraisal:true,...(revisions?{rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesHearing:true,rSeriesIntents:true}:{}),
  ...(memory?{rSeriesRecall:memory,...(corrections?{rSeriesMemoryRevisions:true}:{})}:{})});

export function parkScene(revisions:SocialFixture=false,memory?:RecallMode,corrections=true,partner:"rina"|"lead"="rina") {
  const t=townFixture(revisions,memory,corrections);
  const host="chinatsu";
  t.registry.registerBehavior({id:"test.two-classmates",run(ctx,decision){
    for(const actor of [host,partner]){
      const p=lifeActor(ctx,actor);
      p.place="park";p.suspended=[];p.statuses={};
      p.active=[{serial:p.nextRun++,id:"park-bench",start:ctx.nowMs,segmentStart:ctx.nowMs,elapsed:0,
        duration:20*MINUTE,phase:0,reserved:{}}];
      Object.assign(p.attributes,{energy:88,satiety:75,water:80});
      const open=actor===host||decision==="accept";
      if(Object.hasOwn(p.traits,"social"))p.traits.social=open?99:0;
      if(actor==="lead"){
        // Controlled positive scene: she's looking for company now. The
        // existing social evaluator still decides her answer.
        const m=ctx.getAttribute(localMindKey(actor)) as LocalMind;
        m.needs.company=75;
        ctx.setAttribute(localMindKey(actor),json(m));
      }
      if(Object.hasOwn(p.traits,"sincere"))p.traits.sincere=open?99:0;
      ctx.setAttribute("life.person."+actor,p);
      reconsiderLife(ctx,actor,"meeting-test");
    }
  }});
  t.registry.registerBehavior({id:"test.leave-before-meeting",run(ctx){
    const p=lifeActor(ctx,partner);
    p.place="street";p.active=[];p.suspended=[];p.attributes.energy=19;
    ctx.setAttribute("life.person."+partner,p);
    reconsiderLife(ctx,partner,"body changed before meeting");
  }});
  if(revisions) {
    t.registry.registerBehavior({id:"test.new-run-after-booking",run(ctx,guest){
      const p=lifeActor(ctx,host), other=lifeActor(ctx,partner);
      const atRiver=guest==="accept-river";
      p.active=[{serial:p.nextRun++,id:atRiver?"riverside":"park-run",start:ctx.nowMs,segmentStart:ctx.nowMs,elapsed:0,
        duration:(atRiver?28:30)*MINUTE,phase:0,reserved:{}}];
      if(atRiver){
        p.place=other.place="river";
        other.active=[];
      }
      if(guest==="decline") {
        other.traits.social=0;
        if(Object.hasOwn(other.traits,"sincere"))other.traits.sincere=0;
      }else if(guest==="busy")other.statuses["class-time"]={from:ctx.nowMs,until:null,source:"test-unavailable-to-answer"};
      ctx.setAttribute("life.person."+partner,other);
      ctx.setAttribute("life.person."+host,p);
      if(atRiver)holdVenue(ctx,partner,Object.keys((ctx.getAttribute(STORY) as StoryState).active).find(k=>k.startsWith("r3-social-"))!,ctx.nowMs+MINUTE);
      reconsiderLife(ctx,host,"fixture began an independent run after the original promise");
    }});
    t.registry.registerBehavior({id:"test.ready-to-answer",run(ctx,place){
      if(place==="street")for(const id of [host,partner]){
        const p=lifeActor(ctx,id);p.place=place;p.suspended=[];
        p.active=[{serial:p.nextRun++,id:"street-walk",start:ctx.nowMs,segmentStart:ctx.nowMs,elapsed:0,
          duration:14*MINUTE,phase:0,reserved:{}}];
        ctx.setAttribute("life.person."+id,p);
      }
      const other=lifeActor(ctx,partner);
      delete other.statuses["class-time"];
      ctx.setAttribute("life.person."+partner,other);
      reconsiderLife(ctx,partner,"fixture body free to answer");
    }});
    t.registry.registerBehavior({id:"test.wait-at-venue",run(ctx,id){
      const slot=(ctx.getAttribute(STORY) as StoryState).active[String(id)]!.slot!;
      for(const actor of slot.actors){
        assert.equal(lifeActor(ctx,actor).place,slot.place);
        holdVenue(ctx,actor,String(id),slot.start+2);
      }
    }});
    t.registry.registerBehavior({id:"test.read-current-commitments",run(ctx){
      const s=stateOf(ctx),story=ctx.getAttribute(STORY) as StoryState;
      const view=(who:string)=>freezeDossier(t.config.life,t.options,ctx,s,who,"test-commitment-"+who);
      const views=["chinatsu","rina","lead","shiori"].map(view);
      const own=views[0]!, outsider=views[revisions==="rebooking"?2:3]!;
      assert.equal(validDossier(t.config.life,t.options,s,story,{...outsider,commitments:own.commitments},outsider.actor,ctx.nowMs),false);
      ctx.note("test.commitment-views",json(views.map(x=>[x.actor,x.commitments])));
    }});
  }
  const start=(decision:"accept"|"refuse")=>{
    const e=t.start(19);
    e.advanceVirtual(MINUTE);
    e.runBehavior("test.two-classmates",decision);
    e.advanceVirtual(0);
    return e;
  };
  return {t,start};
}

export function rebookingScene(hearsWithdrawal:boolean) {
  const {t,start}=parkScene("rebooking","active");
  const {auto:_auto,...bench}=t.config.life.actions["park-bench"]!;
  t.config.life.actions["test-busy-park"]={...bench,label:"定向夹具：暂不能中断的现场任务",minutes:45,interrupt:false};
  t.registry.registerBehavior({id:"test.rebooking-withdrawal",run(ctx,where){
    const withdrawing=lifeActor(ctx,"rina"), other=lifeActor(ctx,"shiori");
    if(where==="elsewhere"){withdrawing.place="street";withdrawing.active=[];}
    withdrawing.attributes.energy=19;
    other.place="park";
    other.active=[{serial:other.nextRun++,id:"park-bench",start:ctx.nowMs,segmentStart:ctx.nowMs,elapsed:0,
      duration:20*MINUTE,phase:0,reserved:{}}];
    other.suspended=[];
    other.statuses={"class-time":{from:ctx.nowMs,until:null,source:"test-cannot-answer-yet"}};
    Object.assign(other.attributes,{energy:88,satiety:75,water:80});
    // Don't force a new invitation: this controlled host still wants company
    // despite offering in front of two people. The ordinary scorer decides.
    const host=ctx.getAttribute(localMindKey("chinatsu")) as LocalMind;
    host.needs.company=45;
    ctx.setAttribute(localMindKey("chinatsu"),json(host));
    ctx.setAttribute("life.person.shiori",other);
    ctx.setAttribute("life.person.rina",withdrawing);
    reconsiderLife(ctx,"rina","fixture participant can no longer keep the meeting");
  }});
  t.registry.registerBehavior({id:"test.rebooking-answer",run(ctx,verdict){
    const other=lifeActor(ctx,"shiori");
    delete other.statuses["class-time"];
    other.traits.sincere=verdict==="decline"?0:99;
    if(verdict==="busy")other.active=[{serial:other.nextRun++,id:"test-busy-park",start:ctx.nowMs,segmentStart:ctx.nowMs,elapsed:0,
      duration:45*MINUTE,phase:0,reserved:{}}];
    ctx.setAttribute("life.person.shiori",other);
    reconsiderLife(ctx,"shiori","fixture second participant now free to consider the invitation");
  }});
  const e=start("accept"), before=storyView(e), booking=before.facts.find(f=>f.tag===socialTags.arranged)!;
  assert.deepEqual(booking.actors,["chinatsu","rina"]);
  assert.equal(before.active[booking.chain!]!.slot?.stage,"soft");
  e.advanceVirtual(1);
  e.runBehavior("test.rebooking-withdrawal",hearsWithdrawal?"here":"elsewhere");
  e.advanceVirtual(0);
  return {t,e,old:booking.chain!,booking};
}

export function revisionScene(guest:"accept"|"decline"|"busy"|"accept-river",memory?:RecallMode) {
  const {t,start}=parkScene(true,memory), e=start("accept");
  const before=storyView(e), old=before.facts.find(f=>f.tag===socialTags.arranged)!.chain!;
  const prior=before.active[old]!.slot;
  assert.equal(prior?.stage,"soft");
  e.advanceVirtual(1);
  e.runBehavior("test.new-run-after-booking",guest);
  e.advanceVirtual(0);
  const proposal=storyView(e).facts.find(f=>f.chain===old&&f.tag===socialTags.revision);
  assert.ok(proposal,JSON.stringify({prior,now:e.nowMs,story:storyView(e).active[old]}));
  return {t,e,old,next:old+"-v2",prior,proposal};
}
