import type { Vector3 } from "three";

// A common world-space field for hair, knit, satin and pleats. Its strength
// uses the existing drape response scale, not a claim about weather in m/s.
// Interpolate seeded knots: wind can die away and return from a new angle,
// without polling a clock or consuming a town simulation random number.
function noise(t:number,seed:number){
  const i=Math.floor(t),x=t-i,u=x*x*(3-2*x);
  const a=Math.imul(i+seed,0x45d9f3b),b=Math.imul(i+1+seed,0x45d9f3b);
  const left=Math.imul(a^(a>>>16),0x45d9f3b)/2147483648;
  const right=Math.imul(b^(b>>>16),0x45d9f3b)/2147483648;
  return left+(right-left)*u;
}
export const outdoorAir=.046;
export function airLevel(indoors:boolean,anchor:string,rain:boolean){
  if(!indoors||anchor==="balcony"||anchor==="laundry")return rain?.057:outdoorAir;
  return anchor==="window"?.014:.003;
}

export function breeze(out:Vector3,t:number,p:Vector3,air:number){
  if(!air)return out.setScalar(0);
  const phase=t-.081*p.x+.043*p.z;
  const swell=.5+.5*noise(.33*phase+1.1,37);
  const pulse=.5+.5*noise(.87*phase,76);
  const gust=.17+.87*swell*swell+.42*pulse+.085*noise(2.9*phase,304);
  const angle=-.23+1.08*noise(.185*phase,130)+.32*noise(.56*phase,8);
  return out.set(Math.cos(angle),.11*noise(1.15*phase,88),Math.sin(angle)).multiplyScalar(air*gust);
}
