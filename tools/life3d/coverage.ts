import { readFileSync } from "node:fs";
import { townLife } from "../../src/content/town/life.ts";
import { circulation,survey } from "../../src/content/town/map.ts";
import { ancestors,conditions,ordinaryPlace } from "../../src/life/places.ts";
import { journeyEdges } from "../../src/life/network.ts";
import { MINUTE } from "../../src/life/types.ts";
import {bindings,fixture,shotFor,type Clips,type Locations} from "../../src/life3d/catalog.ts";
import {survey as surveyTown} from "../../src/life3d/walk/survey.ts";
import {itinerary} from "../../src/life3d/walk/itinerary.ts";
import type {TownMoment} from "../../src/observation/town.ts";

const json=(name:string)=>JSON.parse(readFileSync(new URL("../../assets/life3d/"+name+".json",import.meta.url),"utf8"));
export const clips:Clips=json("motions").clips, places:Locations=json("places").places;
export const config=townLife();
// Keep the workshop's local anchors for pose tests. The client places the
// same marks in the town and supplies real classroom seats, shop aisles, etc.
export const townPlaces=surveyTown(json("plan"),places);
const environment={circulation,survey,closed:[]};
const roads=journeyEdges(config,environment);
export function moment(id:string,place:string,progress=0):TownMoment{
  const def=config.actions[id];
  const action={id,serial:1,started:0,segmentStart:0,progress,due:(def?.minutes??15)*MINUTE,partners:[],
    facility:def?.settings?.[place]??def?.facility??null};
  return {surveyed:true,id:config.places[place]?.access?.[0]??"lead",location:place,action,journey:null,concurrent:[],present:[],expression:"Calm"};
}

// A structural eligibility check, not a simulated visit. Try opening and
// shift boundaries over a week, using the same place and setting rules as life.
function available(id:string,place:string){
  const def=config.actions[id]!,site=config.places[place]!;
  const actor=site.access?.[0]??"lead";
  const hours=ancestors(config,place).map(p=>config.places[p]!.opens?.[0]??0);
  const shifts=def.present?config.ordinary[def.present]?.shifts:undefined;
  for(const shift of shifts??[])if(shift.place===place)hours.push(shift.opens[0]);
  for(let day=0;day<(shifts?7:1);day++)for(const minute of hours){
    const at=(day*1440+minute)*MINUTE;
    if(!conditions(config,environment,place,def,at,peer=>ordinaryPlace(config,peer,at)===place,id,actor))return true;
  }
  return false;
}

export function coverage(){
  return Object.entries(config.actions).map(([id,def])=>{
    const cases: {from:string;frame:TownMoment}[]=[];
    if(id===config.travelAction){
      for(const {from,to,minutes,metres} of roads){
        if(!metres)throw Error("路网缺实测距离："+from+" → "+to);
        const nodes=[from,to],journey={nodes,labels:nodes.map(p=>config.places[p]!.label),
          leg:0,legProgress:.25,progress:.25,legMs:minutes*MINUTE,metres};
        const m=moment(id,from,.25);
        cases.push({from:from+" → "+to,frame:{...m,action:{...m.action!,due:journey.legMs},location:null,journey}});
      }
    }else{
      for(const loc of Object.keys(config.places)){
        if(!available(id,loc))continue;
        // Evaluate the last active millisecond: checkout can start after
        // 75%, and the bakery changes clip without a change of anchor.
        const a=moment(id,loc),b=moment(id,loc,1-1/a.action!.due);
        const start=shotFor(a),end=shotFor(b);
        cases.push({from:loc,frame:a});
        if(start.anchor!==end.anchor||start.sequence.join()!==end.sequence.join())cases.push({from:loc,frame:b});
      }
    }
    return {id,label:def.label,registered:!!bindings[id],cases:cases.map(({from,frame})=>{
      const s=shotFor(frame),place=townPlaces[s.place],j=frame.journey;
      const a=place&&fixture(place,s.anchor,frame);
      const props=[...new Set(s.sequence.flatMap(c=>clips[c]?.props??[]))];
      const road=j&&itinerary(j.nodes[0]!,j.nodes[1]!);
      const valid=!!a&&place!.file==="town.glb"&&[a.yaw,a.fov,...a.position,...a.target,...a.camera].every(Number.isFinite)&&
        (!j||!!road&&Math.abs(road.length-j.metres!)<.051&&Math.abs(road.duration*1000-j.legMs)<1880)&&
        s.sequence.every(k=>!!clips[k]&&(!clips[k]!.stride||!!a.path?.length||!!road));
      return {from,facility:frame.action?.facility,scene:s.place,anchor:s.anchor,sequence:s.sequence,props,
        ...(j?{metres:j.metres,legMs:j.legMs}:{}),
        status:!bindings[id]?"尚未实现":!valid?"验证失败":s.generic?"通用动作回退":"映射有效",note:s.generic??""};
    })};
  });
}
if(import.meta.main)console.log(JSON.stringify(coverage(),null,2));
