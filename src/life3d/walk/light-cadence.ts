// The cone and a stationary window do not read the new sun map: the
// reflector is drawn before the eye, with shadow updates disabled. Move
// their regular refresh to the middle of the sun interval. Never extend
// either deadline to achieve that offset, or wait after a discontinuity.
export class LightCadence {
 private sunAt=-Infinity;
 private localDue=-Infinity;
 sun=false;
 local=false;
 reset(){
  this.sunAt=-Infinity;
  this.localDue=-Infinity;
 }
 step(now:number,hz:number,cut:boolean){
  const interval=1000/hz-1;
  const elapsed=now-this.sunAt;
  this.sun=cut||elapsed>=interval;
  this.local=cut||now>=this.localDue;
  if(this.local)this.localDue=now+interval;
  if(this.sun){
   this.sunAt=now;
   // A missed half-cycle can put both passes on the same frame. Advance
   // the next local refresh instead of delaying it. At or below the
   // shadow rate this naturally draws both on every frame.
   this.localDue=Math.min(this.localDue,now+interval*.5);
  }
 }
}
