import type {Plan,Point,NodeXZ} from './path.ts';
import {local,toPaper} from './geography.ts';
import {chart} from '../../player/atlas-data.ts';
import { places } from '../../content/town/map.ts';

// Separate from the 22 simulation addresses. A visit here never adds a route,
// schedule or action to the life clock.
const visits:Record<string,string>={
 lumber:'杉本木材行',railpath:'铁路花径',mill:'水车小屋',wisteria:'紫藤长廊',
 farmstand:'街角蔬菜摊',ajisai:'绣球小径',paddies:'田间小路',inaho:'稻穗神社',station:'青庭站月台',studio:'青庭写真馆',flower:'花店',tea:'和菓子店',
 gymnasium:'体育馆',art:'美术室',photoClub:'摄影部',tennis:'网球场',pool:'泳池边',greenhouse:'园艺温室'
};
export const nameOf=(id:string)=>id==='pin'?'地图标记':visits[id]??places[id]!.label;

export function zoneAt([x,y]:readonly [number,number]){
 const distance=({focus:[u,v]}:typeof chart.districts[number])=>(x-u)**2+(y-v)**2;
 return chart.districts.reduce((a,b)=>distance(a)<distance(b)?a:b);
}
function distanceTo(x:number,z:number,line:NodeXZ[]){
 let d=Infinity;
 for(let i=1;i<line.length;i++){
  const [u,v]=line[i-1]!,[a,b]=line[i]!,dx=a-u,dz=b-v;
  const t=Math.min(1,Math.max(0,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz||1)));
  d=Math.min(d,(x-u-t*dx)**2+(z-v-t*dz)**2);
 }
 return Math.sqrt(d);
}

export function atPlace([x,y,z]:Point,plan:Plan){
 for(const [id,u,v,w,d,a] of plan.blocks){
  if(Math.abs(x-u)>w+d||Math.abs(z-v)>w+d)continue;
  const key=id==='houseBaker'?'bakery':id;
  if(!(key in chart.list))continue;
  const [X,Z]=local([u,v,a],x,z);
  if(Math.abs(X)<w/2+.1&&Math.abs(Z)<d/2+.3)return key;
 }
 let best=Infinity,site='';
 for(const records of [plan.sites,plan.visits]){
  for(const [id,[u,f,v]] of Object.entries(records)){
   const d=(x-u)**2+(z-v)**2;
   if(Math.abs(f-y)<1.48&&d<best&&d<=(id==='station'?13:4.5)**2){best=d;site=id}
  }
 }
 return site;
}

// The campus remains in its authored metre frame. The river bends, platforms,
// frontages and public lanes are all registered to the exported plan.
export function address(person:Point,plan:Plan):[string,string]{
 const [x,y,z]=person;
 if(x>-.61&&x<7.33){
  if(Math.abs(z+77)<2.12)return ['青庭校园','青庭高校西门'];
  if(Math.abs(z+117)<2.21)return ['青庭校园','社团门'];
  if(Math.abs(z+165)<2.19)return ['青庭校园','园艺门'];
 }
 if(x>5&&x<234&&z< -32&&z> -225){
  const zone='青庭校园';
  if(x>15.85&&x<96.15&&z< -83.84&&z> -98.2){
   if(y>=7.14)return [zone,'教学楼天台'];
   if(x>80)return [zone,'教学楼楼梯'];
   const up=y>3.3;
   if(z> -87.4)return [zone,up?'二楼走廊':'一楼走廊'];
   const label=x<40?(up?'学校图书馆':'学校食堂'):x<50.667?(up?'高二教室':'保健室'):
    x<61.333?(up?'二年 B 班':'职员室'):x<72?(up?'二年 C 班':'广播室'):(up?'摄影部':'美术室');
   return [zone,label];
  }
  if(z< -124&&z> -159&&x>52&&x<102)return [zone,'体育馆'];
  if(z< -121&&z> -164&&x<47)return [zone,'网球场'];
  if(z< -169&&x<77)return [zone,'园艺部'];
  if(x>130.58&&x<140.6&&z> -58.7&&z< -42.78)return [zone,'田径部'];
  if(x>209&&x<226&&z< -204.01)return [zone,'体育器材室'];
  if(x>=148&&x<204&&z< -186.8&&z> -192.316)return [zone,'跳远场地'];
  if(x>=171&&x<190&&z< -55.4&&z> -68)return [zone,'跳高场地'];
  if(x>=123&&x<129&&z> -158&&z< -92)return [zone,'操场看台'];
  if(x>=129)return [zone,'操场'];
  if(x>=92&&x<=116&&z> -78)return [zone,'露天泳池'];
  if(x>81&&x<91&&z< -98&&z> -126)return [zone,'体育馆连廊'];
  return [zone,z> -41?'学校正门':'青庭高校'];
 }

 const site=atPlace(person,plan);
 if(site){
  const key=chart.list[site as keyof typeof chart.list].zone;
  return [chart.districts.find(d=>d.id===key)!.name,nameOf(site)];
 }
 const district=zoneAt(toPaper(plan.frame,x,z)).name;
 for(const [kind,width,line] of plan.bridges){
  if(distanceTo(x,z,line)<=width/2)return [district,kind==='wood'?'水车桥':kind==='vermillion'?'潮见桥':kind==='stone'?'东桥':kind==='rail'?'青庭川铁桥':'水车堀木桥'];
 }
 for(const [,u,v,a] of plan.railStops){
  const [along,across]=local([u,v,a],x,z);
  if(Math.abs(along)<5.21&&Math.abs(across)<6.4)return [district,'铁路道口'];
 }
 let best=Infinity,title='';
 for(const [name,width,line] of plan.alleys){
  const d=distanceTo(x,z,line);
  if(d<best&&d<=width/2+4.5){best=d;title=name}
 }
 if(!title&&distanceTo(x,z,plan.trails.loop)<30)title='小镇公园';
 if(!title&&distanceTo(x,z,plan.trails.quay)<16)title='河岸步道';
 return [district,title||district];
}
