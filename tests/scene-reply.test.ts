import assert from "node:assert/strict";
import test from "node:test";
import {replyReactionKey} from "../src/life3d/reply-reaction.ts";
import type {TownMoment,VisibleAction} from "../src/observation/town.ts";
const run:VisibleAction={id:"prepare",started:1,serial:5,segmentStart:3,due:400,progress:0.05,facility:"desk",partners:[]};
const town:TownMoment={id:"lead",location:"room",action:run,concurrent:[],journey:null,expression:"Calm",present:[]};
const key=(action:VisibleAction|null)=>replyReactionKey({...town,action},false,false);

test("可回应的独处动作：仅同一次连续动作复用回应，进度更新不重复触发",()=>{
  for(const id of ["idle","rest","prepare","homework","read","library-read","library-study","sketch","listen-rain","balcony-view","park-bench"]){
    const action={...run,id};
    const token=key(action);
    assert.ok(token,id);
    assert.equal(key({...action,progress:.95}),token);
    assert.notEqual(key({...action,segmentStart:15}),token);
    assert.notEqual(key({...action,serial:6}),token);
    assert.equal(replyReactionKey({...town,action,concurrent:[{...run,id:"idle"}]},false,false),token);
  }
});

test("私密、多人、手忙或移动中不触发；未知动作默认关闭",()=>{
  for(const id of ["walk","shower","wash","sleep","family-call","cook","buy-ticket","morning-class","unknown"])
    assert.equal(key({...run,id}),null,id);
  assert.equal(key(null),null);
  assert.equal(key({...run,partners:["friend"]}),null);
  for(const [paused,privateShot] of [[true,false],[false,true],[true,true]] as const)
    assert.equal(replyReactionKey(town,paused,privateShot),null);
  for(const frame of [undefined,{...town,location:null},{...town,concurrent:[{...run,id:"drink"}]}])
    assert.equal(replyReactionKey(frame,false,false),null);
});
