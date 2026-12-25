import {itinerary} from '../life3d/walk/itinerary.ts';
import {lanes} from '../life3d/walk/lanes.ts';
import {toPaper} from '../life3d/walk/geography.ts';
import {passage,type TownMoment} from '../observation/town.ts';
import {chart} from './atlas-data.ts';

type PaperPoint=readonly [number,number];
const paper=([x,,z]:readonly [number,number,number,...number[]])=>toPaper(chart.frame,x,z);

// The marker uses exactly the same time column as the 3D follow camera.
// In particular, neither the line nor the marker creeps through a closed gate.
export function onChart(town:TownMoment,station?:string) {
 const j=town.journey;
 if(station||!j){
  const id=station??town.location;
  if(id&&Object.hasOwn(chart.list,id))return {here:id,position:chart.list[id as keyof typeof chart.list].p};
  return {here:'',position:undefined};
 }
 const from=j.nodes[j.leg]!,to=j.nodes[j.leg+1]!;
 const line=itinerary(from,to),time=passage(j).progress*line.duration;
 const route:PaperPoint[]=[];
 for(let i=j.leg;i+1<j.nodes.length;i++){
  const a=j.nodes[i]!,b=j.nodes[i+1]!,forward=lanes[a+'>'+b];
  const path=forward??lanes[b+'>'+a]!;
  const threshold=i===j.leg?time:0;
  if(forward){
   for(const p of path)if(p[3]>threshold)route.push(paper(p));
  }else{
   const end=path.at(-1)![3]-threshold;
   for(let k=path.length-1;k>=0;k--)if(path[k]![3]<end)route.push(paper(path[k]!));
  }
 }
 return {here:'',position:paper(line.place(time)),route};
}
