import data from "./lap.json" with {type:"json"};

export type Outfit="uniform"|"home"|"pe";
export const axes=data.axes;
const tracks:Record<string,Partial<Record<Outfit,number[]>>>=data.clips;
const curves:number[][]=[];
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Authored at 24 Hz to seven decimal places in radians. Store identical
// channels once. Base64 VLQ carries integer second differences (sign in bit
// zero); a zero is followed by an unsigned run length. Both sums start at
// zero. Decode only the few curves the observer actually visits.
function decode(text:string){
  let offset=0,velocity=0,angle=0;
  const samples:number[]=[];
  function read(){
    let n=0,shift=0;
    for(;;){
      const byte=alphabet.indexOf(text[offset++]!);
      if(byte<0||shift>25)throw Error("澪的搭膝曲线不完整");
      n|=(byte&31)<<shift;
      if(byte<32)return n;
      shift+=5;
    }
  }
  while(offset<text.length){
    const change=read(),count=change?1:read();
    velocity+=(change&1?-1:1)*(change>>>1);
    for(let i=0;i<count;i++)samples.push((angle+=velocity)/1e7);
  }
  return samples;
}

// Order: left/right elbow, left/right wrist. Time belongs to the current
// take. Pausing, jumping or changing outfits must never advance a counter.
export function sampleLap(out:number[],mode:Outfit,clip:string,seconds:number){
  const keys=tracks[clip]?.[mode];
  if(!keys||!Number.isFinite(seconds))return false;
  const frame=Math.max(0,seconds*24);
  for(let k=0;k<4;k++){
    const id=keys[k];
    if(id===undefined){out[k]=0;continue;}
    const track=curves[id]??=decode(data.curves[id]!);
    const end=track.length-1,at=Math.min(frame,end),i=Math.floor(at),f=at-i;
    out[k]=track[i]!*(1-f)+track[Math.min(i+1,end)]!*f;
  }
  return true;
}
