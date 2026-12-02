import { readFileSync } from "node:fs";
import { officialTown } from "../../src/app/town-session.ts";
import { ancestors,matches } from "../../src/life/places.ts";
import {bindings,shotFor, type Clips,type Locations} from "../../src/life3d/catalog.ts";
import type {TownMoment} from "../../src/observation/town.ts";

const json=(name:string)=>JSON.parse(readFileSync(new URL("../../assets/life3d/"+name+".json",import.meta.url),"utf8"));
export const clips:Clips=json("motions").clips, places:Locations=json("places").places;
export const config=officialTown().config.life;
export function moment(id:string,place:string,progress=0):TownMoment{
  const action={id,serial:1,started:0,segmentStart:0,progress,due:900000,partners:[],facility:config.actions[id]?.facility??null};
  return {id:"lead",location:place,action,journey:null,concurrent:[],present:[],expression:"Calm"};
}

// Check inherited facilities as well as exact locations. No dependency on translated descriptions.
export function coverage(){
  return Object.entries(config.actions).map(([id,def])=>{
    const cases: {from:string;frame:TownMoment}[]=[];
    if(id==="walk"){
      for(const {from,to,minutes} of config.edges){
        const nodes=[from,to],journey={nodes,labels:nodes,leg:0,legProgress:.25,progress:.25,legMs:minutes*60000};
        cases.push({from:from+" → "+to,frame:{...moment(id,from,.25),location:null,journey}});
      }
    }else{
      for(const [loc,p] of Object.entries(config.places)){
        if(!p.facilities||def.place&&!matches(config,loc,def.place,def.exact))continue;
        if(def.facility&&!ancestors(config,loc).some(l=>config.places[l]!.facilities?.includes(def.facility!)))continue;
        const a=moment(id,loc), b=moment(id,loc,.75);
        cases.push({from:loc,frame:a});
        if(shotFor(a).anchor!==shotFor(b).anchor)cases.push({from:loc,frame:b});
      }
    }
    return {id,label:def.label,facility:def.facility??"",registered:!!bindings[id],cases:cases.map(({from,frame})=>{
      const s=shotFor(frame), a=places[s.place]?.anchors[s.anchor];
      const props=[...new Set(s.sequence.flatMap(c=>clips[c]?.props??[]))];
      const valid=!!a&&s.sequence.every(k=>!!clips[k]&&(!clips[k]!.stride||!!a.path?.length));
      return {from,scene:s.place,anchor:s.anchor,sequence:s.sequence,props,
        status:!bindings[id]?"尚未实现":!valid?"验证失败":s.generic?"通用动作回退":"完整实现",note:s.generic??""};
    })};
  });
}
if(import.meta.main)console.log(JSON.stringify(coverage(),null,2));
