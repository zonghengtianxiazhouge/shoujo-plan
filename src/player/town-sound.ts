import { castIds,fieldPeriod,weekdayClasses } from "../content/town/cast.ts";
import { places } from "../content/town/map.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { dayNumber,occurrence,pauses } from "../life/calendar.ts";
import { lifeActor,lifeEnvironment } from "../life/runtime.ts";
import { open } from "../life/places.ts";
import { MINUTE } from "../life/types.ts";
import type { Observation } from "../observation/types.ts";

const periods=[...weekdayClasses,fieldPeriod];
const campus=(id?:string|null)=>id==="school"||!!id&&places[id]?.parent==="school";

// A timetable boundary, not the PE announcement timer. A moved or cancelled
// period uses its actual window. A single student on leave cannot silence it.
export function schoolBellAt(engine:SimulationEngine,at:number){
  const read={getAttribute:(id:string)=>engine.attribute(id)};
  const env=lifeEnvironment(read),day=dayNumber(at);
  return castIds.some(id=>{
    const student=lifeActor(read,id);
    return periods.some(period=>{
      const p=occurrence(student,day,period,true);
      return p&&campus(p.entry.place)&&open({places,edges:[]},env,p.entry.place,p.end===at?at-1:at)&&
        (p.start===at||p.end===at||pauses(p,env.circulation).some(b=>b.start===at||b.end===at));
    });
  });
}

function soundscape(ctx:AudioContext){
  const master=ctx.createGain();
  master.gain.value=0;master.connect(ctx.destination);
  // Local stereo textures; neither sound nor volume consumes a world draw.
  const hz=ctx.sampleRate;
  let seed=271;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  function layer(wet:boolean){
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain();
    const buffer=ctx.createBuffer(2,(wet?11:5)*hz,hz);
    for(let ch=0;ch<2;ch++){
      const data=buffer.getChannelData(ch);
      for(let i=0;i<data.length;i++)data[i]=(random()*2-1)*(wet ? .3 : 1);
      if(!wet)continue;
      // Scattered short impacts above the soft, continuous wash.
      for(let start=0;start<data.length;start+=1+Math.floor(random()*.027*hz)){
        const omega=2*Math.PI*(900+random()*3100)/hz,decay=hz*(.001+random()*.004);
        const strength=.12+.8*random()**3;
        for(let j=0;j<decay*5;j++){
          const at=(start+j)%data.length;
          data[at]=data[at]!+strength*Math.exp(-j/decay)*(.6*Math.sin(omega*j)+random()-.5);
        }
      }
    }
    source.buffer=buffer;source.loop=true;
    filter.type=wet?"bandpass":"lowpass";filter.Q.value=.75;level.gain.value=0;
    source.connect(filter).connect(level).connect(master);source.start();
    return (frequency:number,gain:number)=>{
      filter.frequency.setTargetAtTime(frequency,ctx.currentTime,.22);
      level.gain.setTargetAtTime(gain,ctx.currentTime,.32);
    };
  }
  const room=layer(false),rain=layer(true);

  // A mechanical school bell. The hammer rebounds against the same metal.
  const hit=ctx.createBuffer(1,2*hz,hz),samples=hit.getChannelData(0);
  const modes=[[642,.024,3.7],[977,.038,2.7],[986,.027,2.9],[1587,.029,3.9],[2314,.02,6],[3782,.016,8.5]] as const;
  for(let i=0;i<hz*1.6;i++){
    const t=i/hz;
    let value=(random()-.5)*.09*Math.exp(-330*t);
    for(const [f,level,decay] of modes)value+=level*Math.exp(-decay*t)*Math.sin(2*Math.PI*f*t);
    samples[i]=value*(1-Math.exp(-1400*t));
  }
  for(let i=Math.floor(hz*1.6)-1;i>=0;i--){
    const value=samples[i]!;
    samples[i+Math.round(.092*hz)]!+=.74*value;
    samples[i+Math.round(.191*hz)]!+=.67*value;
    samples[i+Math.round(.303*hz)]!+=.58*value;
  }
  let strike:AudioBufferSourceNode|undefined,mix="";
  function stopBell(at:number){
    const playing=strike;strike=undefined;
    if(playing)playing.stop(at);
  }
  return {
    ctx,
    play(inside:boolean,wet:boolean,volume:number,bell:boolean,live:boolean){
      const key=[inside,wet,volume].join();
      if(mix!==key){
        mix=key;
        room(inside?185:380,inside ? .047 : .075);
        rain(inside?1080:2400,wet ? (inside ? .114 : .173) : 0);
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(volume/100,ctx.currentTime,.03);
      }
      if(!live||bell)stopBell(ctx.currentTime);
      if(bell){
        const next=ctx.createBufferSource();next.buffer=hit;
        next.onended=()=>{next.disconnect();if(strike===next)strike=undefined;};
        next.connect(master);next.start();strike=next;
      }
    },
    mute(){
      if(!mix)return;
      const now=ctx.currentTime,end=now+.012;
      const gain=master.gain;
      if(typeof gain.cancelAndHoldAtTime==="function")gain.cancelAndHoldAtTime(now);
      else {const value=gain.value;gain.cancelScheduledValues(now);gain.setValueAtTime(value,now);}
      gain.linearRampToValueAtTime(0,end);
      stopBell(end);mix="";
    }
  };
}

function townSound(unavailable:()=>void){
  let audio:ReturnType<typeof soundscape>|undefined,enabled=false,volume=0;
  let last:{time:number;wall:number}|undefined;
  const foreground=()=>!document.hidden&&document.hasFocus();
  let resuming:AudioContext|undefined;
  function reset(){
    last=undefined;
    if(audio&&audio.ctx.state!=="closed")try{audio.mute();}catch{fail(audio.ctx);}
  }
  function dispose(ctx:AudioContext){
    ctx.onstatechange=null;
    if(ctx.state!=="closed")void ctx.close().catch(()=>{});
  }
  function close(){
    last=undefined;
    const closing=audio;audio=undefined;resuming=undefined;
    if(closing)dispose(closing.ctx);
  }
  function fail(ctx?:AudioContext){
    if(ctx&&audio?.ctx!==ctx)return;
    enabled=false;close();unavailable();
  }
  function unlock(event?:Event){
    if(!enabled||!volume||!foreground()||event&&!event.isTrusted||!navigator.userActivation.hasBeenActive)return;
    try{
      if(audio?.ctx.state==="closed")close();
      if(!audio){
        const ctx=new AudioContext();
        try{audio=soundscape(ctx);}catch{dispose(ctx);fail();return;}
        ctx.onstatechange=()=>{
          if(audio?.ctx!==ctx)return;
          if(ctx.state==="closed")fail(ctx);
          else if(ctx.state!=="running")reset();
        };
      }
      const {ctx}=audio;
      if(ctx.state!=="running"&&resuming!==ctx){
        resuming=ctx;
        void ctx.resume().catch(()=>fail(ctx)).finally(()=>{if(resuming===ctx)resuming=undefined;});
      }
    }catch{fail();}
  }
  const listeners=new AbortController(),options={capture:true,signal:listeners.signal};
  document.addEventListener("pointerdown",unlock,options);
  document.addEventListener("keydown",unlock,options);
  window.addEventListener("focus",unlock,{signal:listeners.signal});
  window.addEventListener("blur",reset,{signal:listeners.signal});
  document.addEventListener("visibilitychange",()=>{reset();if(!document.hidden)unlock();},options);
  return {
    set(on:boolean,amount:number){
      enabled=on;volume=Math.max(0,Math.min(100,amount));
      if(!enabled||!volume)close();else unlock();
    },
    update(view:Observation,active:boolean,bellAt:(at:number)=>boolean){
      if(!active||!audio||audio.ctx.state!=="running"||!foreground()||!view.town||view.paused||view.rate<=0||view.presentationHeld)return reset();
      const {time,rate,town}=view,trip=town.journey,site=view.station??town.location;
      const inside=!!site&&site!=="school"&&["home","shop","school"].includes(places[site]?.category??"");
      const school=trip?campus(trip.nodes[trip.leg])&&campus(trip.nodes[trip.leg+1]):campus(site);
      // Sample only contiguous live time. Never play bells missed while the
      // window was away, a save was loaded, or a jump crossed several periods.
      const wall=performance.now(),minute=Math.floor(time/MINUTE)*MINUTE;
      const live=school&&rate<10;
      // A slow foreground frame can still cross one real bell. UI refreshes
      // between ticks must not shorten the wall interval of that same tick.
      const ring=live&&!!last&&last.time<minute&&wall-last.wall<MINUTE&&time-last.time<MINUTE&&
        time-last.time<=(wall-last.wall+250)*rate&&bellAt(minute);
      if(!live||time!==last?.time)last=live?{time,wall}:undefined;
      try{audio.play(inside,view.weather==="rain",volume,ring,live);}catch{fail(audio.ctx);}
    },
    reset,
    destroy(){listeners.abort();close();}
  };
}

const soundKey="shoujo.player.sound.v1";
export function bindTownSound(panel:HTMLElement){
  const section=document.createElement("section");
  section.className="settings-group town-sound";
  section.innerHTML=`<h3>小镇声音</h3>
    <label class="wind-switch">环境音与上下课铃<input type="checkbox" role="switch" id="town-sound-on"></label>
    <div><label for="town-volume">音量</label><input type="range" id="town-volume" min="0" max="100" value="40">
      <output for="town-volume"></output></div>
    <p role="status" hidden></p>`;
  panel.append(section);
  const on=section.querySelector<HTMLInputElement>("#town-sound-on")!;
  const volume=section.querySelector<HTMLInputElement>("#town-volume")!;
  const amount=section.querySelector("output")!,status=section.querySelector("p")!;
  const message=(text:string)=>{status.hidden=!text;status.textContent=text;};
  const sound=townSound(()=>{
    on.checked=false;volume.disabled=true;
    message("声音暂时无法播放，请检查声音设备后重新开启。");
  });
  try{
    const saved=JSON.parse(localStorage.getItem(soundKey)??"null");
    if(saved?.version===1&&Number.isInteger(saved.volume)&&saved.volume>=0&&saved.volume<=100){
      on.checked=saved.enabled===true;volume.value=String(saved.volume);
    }
  }catch{ /* An unreadable preference leaves this launch quiet. */ }
  function apply(){
    volume.disabled=!on.checked;
    amount.value=volume.value+"%";
    sound.set(on.checked,volume.valueAsNumber);
  }
  function save(){
    message("");
    try{localStorage.setItem(soundKey,JSON.stringify({version:1,enabled:on.checked,volume:volume.valueAsNumber}));}
    catch{message("声音设置只在本次生效。");}
    apply();
  }
  on.onchange=volume.onchange=save;
  volume.oninput=apply;
  apply();
  return sound;
}
