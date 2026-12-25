// Ordinary pupils are scenery, not aliases for a named student. Their
// staggered arrival at the serving windows drives both the visible line
// and the pressure on the cafeteria. All times are local virtual minutes.
export const lunchBell=720;
export const lunchService=.55;
export function lunchWave(weekday:number){
  if(!weekday||weekday===6)return [];
  const athletics=weekday===2||weekday===4;
  let free=0;
  const calls=Array.from({length:15},(_,i)=>{
    const room=i%3;
    // The neighbouring classes use the same stairs. In the class with
    // the shorter last period the first few arrive before the noon rush.
    const release=lunchBell-(athletics&&room===0?10:0);
    const seat=(i*7+weekday*3)%15;
    const ready=release+1.83+((i*11+weekday*5)%15)*.284+(i%4)*.15;
    return {room,seat,ready,release};
  }).sort((a,b)=>a.ready-b.ready);
  return calls.map(({room,seat,ready,release},i)=>{
    const served=Math.max(ready,free)+lunchService;
    free=served;
    return {room,seat,ready,served,release,leave:served+16+(i*3+weekday*7)%15};
  });
}

export function lunchWait(weekday:number,minute:number){
  return lunchWave(weekday).reduce((wait,x)=>x.ready<=minute?Math.max(wait,x.served-minute):wait,0);
}

// Two tables in the middle aisle. Sitting across from someone is a choice
// made when the food is in hand, not a planned interaction or a friendship.
export const lunchTables=[["east-window","east-hall"],["west-window","west-hall"]] as const;
export const bakeryBench=[["bread-east","bread-west"]] as const;
export const cafeTables=[["daisy-window","daisy-hall"],["shelf-window","shelf-hall"],
 ["blue-window","blue-hall"],["port-window","port-hall"]] as const;
export const roofBenches=[["shade-left","shade-right"],["sun-left","sun-right"]] as const;
export function takeSeat(occupied:ReadonlyMap<string,number>,social:number,ease:number,outward:number,
  tables:readonly (readonly [string,string])[]=lunchTables){
 const wantsCompany=(social-48)*.22+(ease-50)*.14+outward*8;
 let best:string|undefined,priority=-Infinity;
 for(const [index,table] of tables.entries())for(const [side,seat] of table.entries()){
  if(occupied.has(seat))continue;
  const opposite=occupied.get(table[1-side]!);
  const view=(side===0?1:-1)*(ease<45?1.7:.72)+(index===0?outward:-outward);
  const score=view+(opposite===undefined?0:opposite-32+wantsCompany);
  if(score>priority){priority=score;best=seat;}
 }
 return best;
}
