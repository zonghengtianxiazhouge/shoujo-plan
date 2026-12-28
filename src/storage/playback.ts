import { array, integer, MAX_TIME_MS } from "../core/json.ts";
import { fields } from "./codec.ts";
import { parseOrigin } from "./timeline.ts";

// Optional visual cursors are player state, never world commands.
export interface TransferCursor { key:string; at:number; elapsed:number }
/** Optional public camera/locomotion cursor; no indoor movement enters the engine. */
export interface RoomArrivalCursor {
  key:string; target:string; source:string; from:[number,number,number]; yaw:number;
  exit:"rise"|"get_up"|null; at:number; elapsed:number;
}
/** View-only references to witnessed public events. Never include prose or model inputs. */
export type Sight={target:string;seen:number[]};
export interface PlaybackMemory { transfer?:TransferCursor; arrival?:RoomArrivalCursor; sight?:Sight }
function readSight(raw:unknown,n:number):PlaybackMemory{
  if(raw===undefined)return {};
  const data=fields(raw,"观察记录",["target","seen"]);
  if(typeof data.target!=="string"||!/^@?[a-z][a-z0-9-]{0,63}$/u.test(data.target))throw Error("观察对象无效");
  const seen=array(data.seen,"亲眼所见").map(i=>integer(i,"观察位置",0,n-1));
  if(seen.some((v,i)=>i&&seen[i-1]!>=v))throw Error("观察记录次序无效");
  return {sight:{target:data.target,seen}};
}
export const indoorPaceTag=":indoor-pace-1";
function readArrival(raw:unknown,now:number):PlaybackMemory {
  if(raw===undefined)return {};
  const {key,target,source,from,yaw,exit,at,elapsed}=fields(raw,"室内移动记录",
    ["key","target","source","from","yaw","exit","at","elapsed"]);
  const anchor=(s:unknown):s is string=>typeof s==="string" && /^[a-z][a-z0-9-]{0,31}$/u.test(s);
  if(typeof key!=="string"||!key.endsWith(indoorPaceTag)||key.length>180||!anchor(target)||!anchor(source)||
    !Array.isArray(from)||from.length!==3||!from.every(x=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=4)||
    typeof yaw!=="number"||!Number.isFinite(yaw)||Math.abs(yaw)>8||
    exit!==null&&exit!=="rise"&&exit!=="get_up"||typeof at!=="number"||!Number.isSafeInteger(at)||at<0||at>now||
    typeof elapsed!=="number"||!Number.isFinite(elapsed)||elapsed<0||elapsed>25_000)throw Error("室内移动记录无效。");
  return {arrival:{key,target,source,from:[from[0],from[1],from[2]],yaw,exit,at,elapsed}};
}
function readTransfer(raw:unknown,now:number):PlaybackMemory {
  if(raw===undefined)return {};
  const {key,at,elapsed}=fields(raw,"动作衔接记录",["key","at","elapsed"]);
  if(typeof key!=="string" || !key.length || key.length>1024 || typeof at!=="number" ||
     !Number.isSafeInteger(at) || at<0 || at>now || typeof elapsed!=="number" ||
     !Number.isFinite(elapsed) || elapsed<0 || elapsed>MAX_TIME_MS/1000)throw Error("动作衔接记录无效。");
  return {transfer:{key,at,elapsed}};
}

// Identical bounds and normalization at both sides of the wire, including
// incremental checkpoints which must not materialize the complete journal.
export function playback(data:{sight?:unknown;transfer?:unknown;arrival?:unknown;timeline?:unknown},now:number,count:number) {
  return {...readSight(data.sight,count),...readTransfer(data.transfer,now),...readArrival(data.arrival,now),
    ...(data.timeline===undefined?{}:{timeline:parseOrigin(data.timeline,now)})};
}
