// Presentation time only. A paused shot can be 200 ms old on resume;
// its age is not movement, even while waiting for a free GPU slot.
export class ViewTime {
  private previous:number|undefined;
  private resuming=false;
  reset(){this.previous=undefined;this.resuming=false;}
  resume(now:number){
    if(this.previous!==undefined){
      this.previous=Math.max(this.previous,now);
      this.resuming=true;
    }
  }
  staleResume(timestamp:number){
    return this.resuming&&this.previous!==undefined&&timestamp<=this.previous;
  }
  seconds(timestamp:number){
    if(this.previous===undefined)return 0;
    return Math.min(.1,Math.max(0,timestamp-this.previous)/1000);
  }
  drawn(timestamp:number){
    this.resuming=false;
    // A subsequent rAF timestamp can still trail the first real sample.
    if(this.previous===undefined||timestamp>this.previous)this.previous=timestamp;
  }
}
