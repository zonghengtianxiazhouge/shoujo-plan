import { familyOf, type Clips } from "./catalog.ts";

export const period=120;
// Enter exactly once, then vary only what happens AFTER the exchange.
export const transfer=(id:string)=>id==="buy"||id==="put"||id==="take";
export function setting(place:string,anchor:string,sequence:readonly string[]){
  if(place==="room"&&anchor==="desk"&&sequence[0]==="write")return "home";
  if(anchor==="living-room"&&sequence[0]==="sit")return "sofa";
  if(place==="classroom"&&anchor==="desk"&&sequence.join()==="lesson,write")return "class";
  return "";
}
export interface Beat {
  clip:string; start:number; end:number;
  bend:number; glance:number;
  ink:readonly string[];
  reading?:readonly [start:number,end:number,extra:number];
}

// A page lasts two minutes. Spend spare seconds on checking the work or
// thinking, not on moving the hand. Windows are in the authored clip clock.
// The nib has cleared the last stroke before any extra reading time begins.
type Window = readonly [from:number,to:number,weight:number];
const pauses:Record<string,Window>={
  write__think:[.34,.63,2.35],write__review:[.41,.49,1.25],
  write__count:[.53,.63,1],write__support:[.21,.76,2.5],write__rest:[.22,.68,2.4],
  draw__observe:[.425,.58,2.2],draw__frame:[.415,.52,1.65],draw__rest:[.21,.68,2.3],
  draw__gesture:[.50,.60,1],
};
function fitPage(beats:Beat[],clips:Clips,spare:number) {
  // A short page can otherwise leave half a minute on a single pose.
  // Insert a quiet, unused check after a quick gesture, on the same sheet.
  // The strokes, their order, the home-only beats and RNG are untouched.
  if(beats.some(b=>familyOf(b.clip)==="write")){
    const quiet=["write__review","write__think","write__rest"]
      .filter(k=>clips[k]&&!beats.some(b=>b.clip===k));
    for(let i=0;i<beats.length&&quiet.length&&spare>39;i++){
      const b=beats[i]!;
      if(!["write__gesture","write__count","write__stretch"].includes(b.clip))continue;
      const clip=quiet.shift()!, play=clips[clip]!.seconds;
      beats.splice(++i,0,{clip,start:0,end:play,bend:0,glance:0,ink:b.ink});
      spare-=play;
    }
  }
  const rests=beats.map(({clip})=>clips[clip]!.strokes ? [.852,.887,1] as const : pauses[clip]);
  const sum=rests.reduce((w,r)=>w+(r?.[2]??0),0);
  if(!sum)return false;
  let cursor=0;
  for(const [i,b] of beats.entries()){
    const play=b.end-b.start, rest=rests[i];
    b.start=cursor;
    b.bend=0; // Keep the artist's approach and release speeds on both sides.
    if(rest){
      const [from,to,w]=rest, extra=spare*w/sum;
      b.reading=[play*from,play*to+extra,extra];
      cursor+=extra;
    }
    cursor+=play;
    b.end=cursor;
  }
  beats.at(-1)!.end=period;
  return true;
}

// Integral of a gently eased rate change. The clock keeps running throughout
// the rest. This is a function of elapsed time only, including after a seek.
function pagePhase(time:number,duration:number,[start,end,extra]:NonNullable<Beat["reading"]>){
  const h=Math.min(.20,start*.75,(duration-end)*.75,(end-start)/3);
  const ramp=(s:number)=>s<=-h?0:s>=h?s:(s+h)**2/(4*h);
  return (time-extra*(ramp(time-start)-ramp(time-end))/(end-start))/(duration-extra);
}

// A visual deck has no access to the town's RNG. Rebuild any round directly,
// including after a seek; never generate the intervening minutes.
function randomFor(value:string) {
  let state=0;
  for(const c of value)state=(Math.imul(state,31)+c.charCodeAt(0))|0;
  return ()=>{
    state=state+0x9e3779b9|0;
    let x=Math.imul(state^state>>>16,0x21f0aaad);
    x=Math.imul(x^x>>>15,0x735a2d97);
    return ((x^x>>>15)>>>0)/4294967296;
  };
}

export function compose(clips:Clips, sequence:readonly string[], key:string, round:number,
  firstPage=0,venue:ReturnType<typeof setting>="",tired=false) {
  const base=sequence[0]!;
  const rand=randomFor(key+":"+round);
  const beats:Beat[]=[];
  const discussion=sequence.includes("talk_sit");
  const all=Object.keys(clips).filter(c=>sequence.includes(familyOf(c))&&(!discussion||c!=="lesson__answer")
    &&!clips[c]!.classroomOnly&&!clips[c]!.sofaOnly);
  const alternate=(r:number)=>(r+firstPage)%2!==0;
  let total=0, ink:string[]=[];
  const last=()=>beats.at(-1)?.clip;
  function add(clip:string) {
    const m=clips[clip];
    if(!m)throw Error("生活片段缺少动作："+clip);
    const d=m.stride?6:m.seconds*(.96+.12*rand());
    beats.push({clip,start:total,end:total+d,bend:m.stride?0:.13*(2*rand()-1),
      glance:rand()<.32?0:2*rand()-1,ink});
    if(m.strokes)ink=[...ink,clip];
    total+=d;
  }

  // Draw without replacement. The most recent gesture is never drawn twice.
  function deck(options:string[]) {
    let left=options.filter(c=>!beats.some(b=>b.clip===c));
    return ()=>{
      if(!left.length)left=[...options];
      const choices=left.filter(n=>n!==last());
      if(!choices.length)throw Error("缺少可轮换的动作："+options.join(", "));
      const n=choices[Math.floor(rand()*choices.length)]!;
      left.splice(left.indexOf(n),1);
      add(n);
    };
  }
  const family=(id:string)=>all.filter(n=>familyOf(n)===id);
  const fill=(until:number,draw:()=>void)=>{while(total<until)draw();};
  const open=(options:string[],r:number)=>options[Math.floor(randomFor(key+"/open/"+r)()*options.length)]!;
  let restart=base;

  if(base==="write"||base==="draw"){
    // A longer break is natural at her own desk, not in the middle of an
    // exam. Alternate which one she takes on successive pages.
    const home=["write__support","write__stretch"];
    const rest=venue==="home"?home[(Number(randomFor(key+"/rest")()>.5)+round)%2]:"";
    const pauseAfter=rest?(rest==="write__support"?0:2)+Math.floor(rand()*2):-1;
    // A wave to the viewer belongs at home, never in a study hall or exam.
    const breaks=deck(family(base).filter(c=>!clips[c]!.strokes&&!c.endsWith("__page")&&!home.includes(c)
      &&(c!=="write__gesture"||venue==="home")));
    const labels=base==="write"?["base","origin","result"]:["base","moon","stars"];
    labels.splice(1+Math.floor(rand()*3),0,base==="write"?"axes":"feather");
    const sheet=(r:number)=>labels.map(n=>alternate(r)?base+"__alt_"+n:n==="base"?base:base+"__"+n);
    if(round){
      ink=sheet(round-1);
      add(base+"__page");
      ink=[];
    }
    // Each mark is made once, with a different held-pen gesture afterwards.
    for(const [i,name] of sheet(round).entries()){
      add(name);
      if(rest&&i===pauseAfter)add(rest);else breaks();
    }
  }else if(base==="read"){
    const openings=["read","read__margin","read__detail"];
    add(open(openings,round));restart=open(openings,round+1);
    const read=deck(family("read").filter(n=>n!=="read__turn"));
    fill(24+rand()*18,read);
    add(sequence.includes("flip")&&rand()<.5?"flip":"read__turn");
    fill(66+rand()*12,read);
    if(sequence.includes("write")){
      add(alternate(round)?"write__alt_base":"write");add("write__review");
    }else if(sequence.includes("talk_sit")){
      deck(family("talk_sit"))();deck(family("listen_sit"))();
    }else if(rand()<.5)add("read__turn");
    fill(113,read);
  }else if(sequence.includes("write")){
    let relaxed:string[]=[];
    if(venue==="class"){
      // A short doze is an outward gesture during class, not a sleep action.
      // No consecutive dozing rounds, even if her outward mood changes.
      relaxed=Object.keys(clips).filter(n=>clips[n]!.classroomOnly&&n!=="lesson__doze");
      const nap=round%2===0 && rand()<(tired?.62:.16);
      if(nap){add("lesson");add("lesson__doze");}
      else add(open(relaxed,round));
    }else{
      const openings=family(base).filter(n=>n!=="lesson__answer");
      add(open(openings,round));restart=open(openings,round+1);
    }
    if(discussion){deck(family("listen_sit"))();deck(family("talk_sit"))();}
    const attend=deck(all.filter(n=>familyOf(n)!=="write"));
    fill(25+rand()*20,attend);
    add(alternate(round)?"write__alt_base":"write");
    add(alternate(round)?"write__alt_axes":"write__axes");
    add(rand()<.5?"write__review":"write__think");
    if(rand()<.63)add(alternate(round)?"write__alt_origin":"write__origin");
    if(relaxed.length&&total<88)deck(relaxed)();
    fill(113,attend);
  }else if(venue==="sofa"){
    const lounge=Object.keys(clips).filter(n=>clips[n]!.sofaOnly);
    add(open(lounge,round));restart=open(lounge,round+1);
    const relax=deck(lounge),sit=deck(all);
    let i=0;
    while(total<113)(i++%3===0?sit:relax)();
  }else{
    // Payment happens once. Keep her at the same till checking/waiting.
    const options=transfer(base)?all.filter(c=>c!==base):all;
    const heads=options.filter(c=>familyOf(c)===base);
    restart=open(heads,round+1);
    add(!round && (transfer(base)||base.startsWith("drink"))?base:open(heads,round));
    if(sequence.includes("talk_sit"))deck(family("talk_sit"))();
    const draw=deck(options);
    fill(clips[base]!.stride?period:113,draw);
  }
  // Avoid a double loop where the last gesture meets the next round.
  if(last()===restart){
    const other=family(base).filter(c=>c!==restart&&c!==beats.at(-2)?.clip&& !transfer(c)&&c!=="read__turn");
    const old=beats.pop()!;
    total=old.start;
    if(other.length)add(other[Math.floor(rand()*other.length)]!);
  }
  if((base==="write"||base==="draw")&&total<period&&fitPage(beats,clips,period-total))return beats;
  // With jitter, fitting the last gesture into two minutes can push a
  // second draw just inside the first minute. Keep that first pass intact.
  const seen=new Set<string>();
  const duplicate=beats.find(b=>{
    if(seen.has(b.clip))return true;
    seen.add(b.clip);return false;
  });
  const pass=duplicate?.start??total;
  const fit=clips[base]!.stride||pass*period/total>=62 ? (t:number)=>t*period/total :
    (t:number)=>t<=pass?t*62/pass:62+(t-pass)*(period-62)/(total-pass);
  for(const b of beats){b.start=fit(b.start);b.end=fit(b.end);}
  beats.at(-1)!.end=period;
  return beats;
}

// Phase warp changes the timing inside a phrase without disturbing its
// synchronized props. Gait stays in exact integer strides throughout.
export function sample(clips:Clips, beats:Beat[],seconds:number) {
  const b=beats.find(beat=>seconds<beat.end)!;
  const m=clips[b.clip]!, t=(seconds-b.start)/(b.end-b.start);
  const phase=b.reading?pagePhase(seconds-b.start,b.end-b.start,b.reading):t+b.bend*Math.sin(t*Math.PI)/Math.PI;
  return {clip:b.clip,seconds:m.stride?(seconds-b.start)%m.seconds:phase*m.seconds,
    glance:b.glance*Math.sin(Math.PI*t)**2,ink:b.clip.endsWith("__page")&&phase>=.74?[]:b.ink};
}
