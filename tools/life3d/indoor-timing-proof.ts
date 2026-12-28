import assert from "node:assert/strict";
import { officialTown } from "../../src/app/town-session.ts";
import { INPUT } from "../../src/life/runtime.ts";
import { observeWorld } from "../../src/observation/adapter.ts";
import { shotFor } from "../../src/life3d/catalog.ts";

type Town=ReturnType<typeof officialTown>;
type World=ReturnType<Town["start"]>;
export const preRoll=2000;

// Keep the natural tidy and wash as controls. In the current timetable the
// former leads to laundry, and the latter can start from the sketch desk.
// The desk is not a walkable foot point, so use a separate run to exercise
// the actual crossing from the bed. Never pose the actor or edit a save.
export function indoorTimings(town:ReturnType<typeof officialTown>){
  const world=town.start();
  const read=(w:World)=>observeWorld(w,town.config.life).town!;
  const advance=(w:World,at:number)=>w.advanceVirtual(at-w.nowMs);
  function cut(w:World,at:number,from:string,to:string,variant:"natural"|"tidy-opportunity"){
    advance(w,at-preRoll);
    const snapshot=w.snapshot();
    // No inspection-only event is needed by the player or a restored save.
    const open=()=>town.restore(snapshot);
    const replay=open(),source=read(replay);
    assert.equal(source.location,"room");
    assert.equal(shotFor(source).anchor,from);
    advance(replay,at-1);
    assert.equal(shotFor(read(replay)).anchor,from);
    advance(replay,at);
    const target=read(replay);
    assert.equal(shotFor(target).anchor,to);
    assert.equal(target.action?.id,to==="bedding"?"tidy":"wash");
    if(to==="bedding")assert.equal(target.action!.serial,source.action!.serial);
    else assert.equal(target.action!.started,at);
    return {at:at-preRoll,serial:target.action!.serial,variant,open};
  }
  let tidy:ReturnType<typeof cut>|undefined;
  const end=world.nowMs+7*86_400_000;
  while(world.nowMs<end){
    const moment=read(world),a=moment.action;
    if(moment.location==="room"&&a&&a.segmentStart===a.started){
      const transition=a.started+Math.round(.58*(a.due-a.started));
      if(!tidy&&a.id==="tidy"&&transition-world.nowMs>=preRoll){
        tidy=cut(world,transition,"tidy","bedding","natural");
      }
      if(tidy&&a.id==="sketch"&&a.due-world.nowMs>=preRoll){
        advance(world,a.due-preRoll);
        const before=world.snapshot();
        advance(world,a.due);
        if(read(world).action?.id!=="wash")continue;
        const ordinaryWash=cut(town.restore(before),a.due,"desk","privacy","natural");
        // One extra opportunity at the same decision boundary. The engine
        // handles acceptance, duration and the next action (no wash input).
        const lab=officialTown(),id="inspect-tidy";
        lab.config.life.opportunities[id]={label:"收拾卧室",place:"room",action:"tidy",bonus:90};
        const trial=lab.restore(before);
        trial.scheduleAt(a.due,INPUT,{type:"opportunity",id,actor:"lead"});
        advance(trial,a.due);
        const chosen=read(trial).action!;
        assert.equal(chosen.id,"tidy");assert.equal(chosen.started,a.due);
        const replay=town.restore(trial.snapshot());
        const beat=chosen.started+Math.round(.58*(chosen.due-chosen.started));
        cut(replay,beat,"tidy","bedding","tidy-opportunity");
        const wash=cut(replay,chosen.due,"bedding","privacy","tidy-opportunity");
        console.log("自然：整理→床铺、速写→洗漱。受控对照：同一速写结束时提供整理机会，随后自行洗漱。");
        return {tidy,ordinaryWash,wash};
      }
    }
    world.advanceVirtual(5*60_000);
  }
  throw Error("本周未观测到自然整理床铺与速写后洗漱，请核查当前排程。");
}
