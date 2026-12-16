/** Render-only weather memory, shared by logical locations using one physical map. */
export class RoadWeather {
  private history=new Map<string,{time:number;rain:boolean;value:number}>();
  private time:number|undefined;
  private loading=false;
  entry="new";
  loaded(){this.loading=true;}
  value(map:string){return this.history.get(map)?.value??0;}
  update(map:string|undefined,time:number,rain:boolean){
    if(this.time!==undefined && time<this.time)this.history.clear();
    this.time=time;
    if(!map)return 0;
    const loaded=this.loading;this.loading=false;
    let prev=this.history.get(map);
    // An unrelated imported save has no reconstructible weather history.
    // Continuous play, including time acceleration, never uses this branch.
    const detached=!!(loaded&&prev&&prev.rain!==rain&&time-prev.time>120_000);
    this.entry=detached?"load-detached":loaded?"load-continuous":prev?"continuous":"initial";
    if(!prev||detached)prev={time,rain,value:rain?.89:0};
    const dt=Math.max(0,(time-prev.time)*.001),target=prev.rain?1:0;
    const value=target+(prev.value-target)*Math.exp(-dt/(target?4.8:20));
    this.history.set(map,{time,rain,value});
    return value;
  }
  clear(){this.history.clear();this.time=undefined;this.loading=false;this.entry="new";}
}
