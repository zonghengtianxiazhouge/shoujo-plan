import { DAY_MS } from "../core/clock.ts";
import { sameJson } from "../core/json.ts";
import { MINUTE } from "../life/types.ts";
import type { Turn } from "./types.ts";
import type { Stage } from "./voice-book.ts";

// Each invitation belongs to one delivered line. A choice is a normal utterance,
// not a privileged command. No markup, event names or handler code from a model.
export type Hand="rock"|"paper"|"scissors";
export type Motif="cup"|"moon"|"cat";
export type Offer="duel"|"visit"|"sketch"|"signal";
export const attempts={testWave:"wave",testNod:"nod",testShake:"shake"} as const;
export const gestureNames={wave:"挥了挥手",nod:"点了点头",shake:"摇了摇头"};
export function trialOf(t:Turn) {
  const move=t.reaction?.move;
  return move && Object.hasOwn(attempts,move) ? attempts[move as keyof typeof attempts] : undefined;
}
type Answer=Hand|Motif|"early"|"late"|"nod"|"wave"|"pass";
export type Option={key:Answer;label:string;words:string;match:RegExp};
export type Game={title:string;help:string;options:readonly Option[]};
export type Games=Readonly<Record<Offer,Game>>;
export type Pick={to:string}&(
  {game:Offer;answer:"pass"}|
  {game:"duel";answer:Hand;hers:Hand}|
  {game:"visit";answer:"early"|"late";after:number}|
  {game:"sketch";answer:Motif}|
  {game:"signal";answer:"nod"|"wave"}
);
export const hands=["rock","paper","scissors"] as const;
export const handNames={rock:"石头",paper:"布",scissors:"剪刀"};
export const motifNames={cup:"一杯热茶",moon:"窗边的月亮",cat:"打盹的小猫"};
export const signNames={nod:"点点头",wave:"挥挥手"};
export const throwNote="voice.throw.v1";
export const offerWindow=8*MINUTE;

export function openOffer(previous:Turn|undefined,stage:Stage|null,at:number){
  if(previous?.reply&&previous.reaction?.offer&&stage&&sameJson(previous.encounter?.stage,stage)&&
      previous.reply.at<=at&&at-previous.reply.at<offerWindow)return previous;
}
export function pickFor(games:Games,previous:Turn|undefined,stage:Stage|null,inputAt:number,at:number,line:string):Pick|undefined{
  const t=openOffer(previous,stage,at);
  if(!t||inputAt<t.reply!.at)return;
  const to=t.id,game=t.reaction!.offer!;
  const answer=games[game].options.find(o=>o.match.test(line.trim()))?.key;
  if(!answer)return;
  if(answer==="pass")return {to,game,answer};
  if(game==="duel"&&t.hand&&(answer==="rock"||answer==="paper"||answer==="scissors"))
    return {to,game,answer,hers:t.hand};
  if(game==="visit"&&(answer==="early"||answer==="late")){
    const after=(Math.floor(t.reply!.at/DAY_MS)+1)*DAY_MS+(answer==="early"?1140:1230)*MINUTE;
    return {to,game,answer,after};
  }
  if(game==="sketch"&&(answer==="cup"||answer==="moon"||answer==="cat"))return {to,game,answer};
  if(game==="signal"&&(answer==="nod"||answer==="wave"))return {to,game,answer};
  throw Error("互动选项没有对应的邀请");
}
export function duelResult(hers:Hand,player:Hand){
  return hers===player?"平手":(hands.indexOf(hers)-hands.indexOf(player)+3)%3===1?"她赢":"你赢";
}
export function pickLine(p:Pick,self=false){
  if(p.answer==="pass")return self?"那头没打算参加。":"这回就先不玩了。";
  switch(p.game){
    case "duel":{
      const result=duelResult(p.hers,p.answer);
      return (self?"我":"澪")+"出了"+handNames[p.hers]+"，"+(self?"那头":"你")+"出了"+handNames[p.answer]+"。"+
        (self?result==="她赢"?"我赢了":result==="你赢"?"我输了":"平手":result)+"。";
    }
    case "visit":return "说好"+new Date(p.after).toISOString().slice(5,10).replace("-"," 月 ")+" 日 "+
      new Date(p.after).toISOString().slice(11,16)+" 以后，有空再碰头。";
    case "signal":return "约好的暗号是"+signNames[p.answer]+"。";
    case "sketch":return "这页选了「"+motifNames[p.answer]+"」做题材。";
  }
}
