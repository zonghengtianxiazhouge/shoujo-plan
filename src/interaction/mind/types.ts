import type { SimulationContext } from "../../core/registry.ts";
import type { Reader,Slot } from "../school-days.ts";
import { castIds } from "../../content/town/cast.ts";

export type PersonId=typeof castIds[number];
export function person(id:unknown):id is PersonId{return castIds.some(x=>x===id);}
export type Scene="voice"|"peer"|"solo";
export type View=Pick<SimulationContext,"nowMs"|"getAttribute"|"historyBetween"|"journalCursor">;
export const COMMIT="mind.v1.commit", NOTE="mind.v1.record", DELIVERY="mind.v1.deliver", MODE="mind.v1.online";
export const KEEP_MEMO="keep_memo";
export const live=(r:Reader)=>r.historyBetween(0,r.nowMs,new Set([MODE])).at(-1)?.payload===true;
export type Concern={text:string;remind:string};
export type Mood={feeling:string;about:string;intensity:"light"|"medium"|"high";delta:-1|0|1};
export type Beat="open"|"drop"|"leave";
export type Proposal={activity:string;when:string;with:"self"|"peer"};
export type TurnResult={mind:string;say:string;mood:Mood|null;do:{beat:Beat;volume:"normal"|"whisper";concern:Concern|null;action:string|null;confirm?:"write_now"|"accept";plan?:Proposal}};
export type Cue={actor:PersonId;scene:Scene;reason:string;key:string;peer?:PersonId;root?:string;depth?:number;
  planning?:true;memory?:string;remind?:string;notice?:string;joint?:true;incoming?:string[];pointedAt?:string;sent?:import("../types.ts").Sent;retry?:string;queued?:string};
export type TurnNote={kind:"turn";cue:Cue;place:string|null;result:TurnResult|null;pause?:"glance"|"pause";offer?:Slot;booking?:{id:string;time:number};ignored?:string;recalled?:string[];observations?:number;facts?:number;decision?:string;error?:string;owner?:string};
export type Heard={kind:"heard";turn:string;root:string;peer:PersonId;place:string;listeners:PersonId[];say:string;
  whisper:boolean;action:string|null;booking?:string;blocked?:string;depth:number;stop:boolean;missed:boolean};
export type Source={id:string;at:number;kind:"meal"|"activity"|"spending"|"speech"|"appointment"|"event"|"mind"|"card"|"diary";
  channel:"lived"|"heard_direct"|"heard_relay"|"player_claim"|"personal";text:string;peer?:PersonId;tag?:string;trigger?:string;source_ids?:string[];quote_id?:string;
  site?:string;gist?:string;salient?:true;faded?:true;voice?:true;phase?:string;chosen?:true;practice?:string;interest?:string;consequence?:true;example?:true};
// Card tags are authored retrieval hints. They are never world observations.
export const witnessedEffect=(s:Source)=>s.kind==="event"&&s.channel==="lived"&&(s.tag==="weather"||s.tag==="unexpected");
export type Card={text:string;source_ids:string[];scene_tag:string|null;quote_id:string|null;gist?:string;important?:boolean;site?:string};
export type Friend={peer:PersonId;episode_slice:string;impression:string;source_ids:string[];attitude?:"positive"|"neutral"|"negative"};
export type Review={diary:string;memory_cards:Card[];friend_updates:Friend[];
  mood_and_concerns:{drop_moods:string[];keep_concerns:Concern[]};growth_clues:{topic:string;text:string;source_ids:string[]}[]};
export type Axes={voice:string;privacy:string;guard:string;power:string};
export type Update={dimension:keyof Axes;from:string;to:string;evidence_ids:string[];reason:string};
export type Revision={slot:"habits_and_interests"|"social_style"|"core_values";base_version:number;after:string;
  evidence_ids:string[];reason:string;revises?:string;influence?:{key:string;direction:"more"|"less"}};
export type Entry={v:3;at:number;id:string;actor:PersonId;timeline:string}&(TurnNote|Heard|
  {kind:"review";day:number;value:Review}|{kind:"judge";through:string;observations:number;dayGate?:true;changes:Update[]}|
  {kind:"growth";day:number;patch:Revision|null});
export function log(r:Reader,through=r.nowMs){
  return r.historyBetween(0,through,new Set([NOTE])).map(h=>h.payload as Entry);
}
export const date=(at:number)=>new Date(at).toISOString().slice(0,10);
export const stamp=(at:number)=>new Date(at).toISOString().slice(0,16).replace("T"," ");
