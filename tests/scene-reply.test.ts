import assert from "node:assert/strict";
import test from "node:test";
import {replyReactionKey} from "../src/life3d/reply-reaction.ts";
import type {TownMoment,VisibleAction} from "../src/observation/town.ts";
const run:VisibleAction={id:"prepare",started:1,serial:5,segmentStart:3,due:400,progress:0.05,facility:"desk",partners:[]};
const town:TownMoment={id:"lead",location:"room",action:run,concurrent:[],journey:null,expression:"Calm",present:[]};
test("an actual reply may acknowledge an uninterrupted compatible action, never an invented animation or shared/private action",()=>{
 const key=replyReactionKey(town,false,false);assert.ok(key);
 assert.notEqual(replyReactionKey({...town,action:{...run,segmentStart:15}},false,false),key);
 for(const id of ["walk","shower","wash","sleep","family-call","cook","buy-ticket","morning-class","unknown"])
   assert.equal(replyReactionKey({...town,action:{...run,id}},false,false),null,id);
 assert.equal(replyReactionKey(town,true,false),null);assert.equal(replyReactionKey(town,false,true),null);
 assert.equal(replyReactionKey({...town,action:{...run,partners:["friend"]}},false,false),null);
 assert.equal(replyReactionKey({...town,concurrent:[{...run,id:"drink"}]},false,false),null);
 assert.equal(replyReactionKey({...town,location:null},false,false),null);
});
