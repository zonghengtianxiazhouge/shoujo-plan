// Presentation time only. A paused shot can be 200 ms old on resume;
// its age is not movement, even while waiting for a free GPU slot.
export class ViewTime {
  private previous:number|undefined;
  reset(){this.previous=undefined;}
  resume(now:number){
    if(this.previous!==undefined)this.previous=Math.max(this.previous,now);
  }
  seconds(timestamp:number){
    if(this.previous===undefined)return 0;
    return Math.min(.1,Math.max(0,timestamp-this.previous)/1000);
  }
  drawn(timestamp:number){
    // The first rAF timestamp can precede the input that woke this frame.
    if(this.previous===undefined||timestamp>this.previous)this.previous=timestamp;
  }
}
