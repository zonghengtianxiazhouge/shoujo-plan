import assert from "node:assert/strict";
import {models,msg,stamp} from "./context.mjs";
const format={type:"json_schema",name:"r2_player_move",strict:true,schema:{type:"object",
  properties:{state:{type:"string",enum:["continue","end"]},text:{anyOf:[{type:"string"},{type:"null"}]}},
  required:["state","text"],additionalProperties:false}};
export async function nextPlayer(call,lane,script,at,i){
  assert.ok(!lane.ended);
  const {model,effort}=models.L;
  const rr=await call(script.id+"."+i,"player",{model,reasoning:{effort},store:false,max_output_tokens:6144,
    input:[msg("system","你是发出声音的那个人，不是澪。你的背景："+script.persona+
      "。按自己的事和刚听到的回应说一句，可以换话题、追问、误会、略过或不同意。不复述整句，也不用每次让她二选一。"+
      "你真想走就选择结束；告别只能是结束时说，结束可不说任何话。继续时只说一句对她的原话。"),
      msg("user",JSON.stringify({时刻:stamp(at),往来:lane.rows().slice(-12).map(r=>[r.role==="user"?"你":"澪",r.text])}))],
    text:{format}});
  if(rr.error)return {error:rr.error};
  try{return readMove(rr.raw);}
  catch(e){return {error:{code:"player_format",message:e.message}};}
}
export function readMove(raw){
  const z=JSON.parse(raw);assert.ok(Object.keys(z).length===2&&["continue","end"].includes(z.state));
  assert.ok(typeof z.text==="string"&&z.text.trim()||z.state==="end"&&z.text===null);
  return z;
}
// A goodbye may get one last response. An empty stop gets none. Never call
// the simulated player again after either kind of end.
export function step(lane,move,at){
  if(move.text!==null)lane.add("user",move.text,at);
  if(move.state==="end")return move.text===null?"closed":"one_last_reply";
  return "continue";
}
