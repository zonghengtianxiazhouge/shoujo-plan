import { DAY_MS } from "../core/clock.ts";
import { MINUTE } from "./types.ts";
import type { CrossingSignal, Edge, Environment, Leg, LifeConfig, RoadSurvey, Route } from "./types.ts";

type MapConfig = Pick<LifeConfig,"network"|"edges">;
type Street = Edge & { wetMinutes?:number; metres?:number; signal?:CrossingSignal };
type Streets = Map<string, Map<string,Street>>;

export const hasNetwork=(config:MapConfig,env:Environment)=>
  !!config.network && config.network.edition===env.circulation;

// This is an index of immutable survey data, never of a save, ACL or live weather.
const surveys=new WeakMap<RoadSurvey,Streets>();
function index(config:MapConfig,env:Environment){
  const applied=config.network!;
  const network=!env.survey&&applied.original?applied.original:applied;
  const cached=surveys.get(network);
  if(cached)return cached;
  const streets:Streets=new Map();
  const add=(s:Street)=>{
    const signal=network.signals?.[s.from+">"+s.to];
    if(signal)s.signal=signal;
    if(!streets.has(s.from))streets.set(s.from,new Map());
    streets.get(s.from)!.set(s.to,s);
  };
  for(const [a,b,minutes,wetMinutes,metres] of network.paths){
    add({from:a,to:b,minutes,wetMinutes,metres});
    add({from:b,to:a,minutes,wetMinutes,metres});
  }
  surveys.set(network,streets);
  return streets;
}

export function journeyEdges(config:MapConfig,env:Environment):Street[]{
  if(!hasNetwork(config,env))return config.edges;
  const known=index(config,env);
  // Registered additions keep their own links to the physical town.
  return [...[...known.values()].flatMap(row=>[...row.values()]),
    ...config.edges.filter(e=>!known.has(e.from)||!known.has(e.to))];
}

export function surveyedPath(config:MapConfig,env:Environment,from:string,to:string){
  if(!hasNetwork(config,env))return;
  const network=config.network!,known=index(config,env);
  const head=known.get(from);
  if(!head||!known.has(to))return;
  if(from===to)return [];
  const direct=head.get(to);
  if(direct)return [direct];
  const gate=network.interchange;
  return [head.get(gate)!,known.get(gate)!.get(to)!];
}

// One thirty-second of a minute is exact in both integer milliseconds
// and binary minutes. The wait is short, never rounded below clearance.
const pulse=MINUTE/32;
function closure(signal:CrossingSignal,time:number){
  const t=time%DAY_MS;
  // Sorted, disjoint windows for this crossing. Midnight is outside service.
  const line=signal.windows;
  let lo=0,hi=line.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(line[mid]![0]<=t)lo=mid+1;else hi=mid;
  }
  const slot=line[lo-1];
  if(slot&&t<slot[1])return {since:t-slot[0],remaining:slot[1]-t};
}
function cost(street:Street,rain:(place:string)=>boolean){
  return street.wetMinutes!==undefined&&(rain(street.from)||rain(street.to))?street.wetMinutes:street.minutes;
}
function crossing(signal:CrossingSignal|undefined,walking:number,start:number){
  if(!signal)return;
  const atMs=Math.round(walking*MINUTE*signal.progress);
  const stop=closure(signal,start+atMs);
  if(stop)return {atMs,ms:Math.ceil(stop.remaining/pulse)*pulse};
}
export function budget(path:Street,rain:(place:string)=>boolean,start:number):Leg{
  if(path.metres===undefined)return {minutes:path.minutes};
  const minutes=cost(path,rain);
  const wait=crossing(path.signal,minutes,start);
  return {minutes:minutes+(wait?.ms??0)/MINUTE,metres:path.metres,...(wait?{wait}:{})};
}
// Reverse the walk. If the latest possible approach would be in a
// closure, the last feasible departure is BEFORE the warning bell.
export function leaveBy(path:Street,rain:(place:string)=>boolean,arrival:number){
  const span=cost(path,rain)*MINUTE;
  const start=arrival-span;
  if(!path.signal)return start;
  const stop=closure(path.signal,start+Math.round(span*path.signal.progress));
  return stop?start-(Math.floor(stop.since/pulse)+1)*pulse:start;
}

export function validTravel(config:MapConfig,env:Environment,path:Route,start:number){
  if(!hasNetwork(config,env))return path.legs===undefined;
  if(!Array.isArray(path.legs)||path.legs.length!==path.nodes.length-1)return false;
  const known=index(config,env);
  let minutes=0;
  for(const [i,leg] of path.legs.entries()){
    const a=path.nodes[i]!,b=path.nodes[i+1]!,edge=known.get(a)?.get(b);
    if(!leg||typeof leg!=="object"||leg.metres!==edge?.metres||typeof leg.minutes!=="number")return false;
    if(edge){
      const walking=leg.minutes-(leg.wait?.ms??0)/MINUTE;
      if(walking!==edge.minutes&&walking!==edge.wetMinutes)return false;
      const stop=crossing(edge.signal,walking,start+minutes*MINUTE);
      if(stop?stop.ms!==leg.wait?.ms||stop.atMs!==leg.wait?.atMs:leg.wait!==undefined)return false;
    }else if(leg.wait!==undefined||known.has(a)&&known.has(b)||
      !config.edges.some(e=>e.from===a&&e.to===b&&e.minutes===leg.minutes))return false;
    minutes+=leg.minutes;
  }
  return path.travelMinutes===minutes;
}
