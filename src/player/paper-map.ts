import {chart as atlas} from './atlas-data.ts';
import {mapIcon,compass} from './atlas-symbols.ts';
import {atlasImage,mapOverview} from './atlas-image.ts';
import {nameOf,zoneAt} from '../life3d/walk/atlas.ts';
import {places} from '../content/town/map.ts';
import skin from './atlas-skin.html';

type Pair=readonly [number,number];
type Rect=readonly [number,number,number,number];
type Camera={x:number;y:number;s:number};
type Stop={name:string;p:Pair;floor?:number|null;min:number;zone:string;symbol:string;opens?:readonly number[]|undefined};
export type AtlasView={
 here:string;
 position:Pair|undefined;
 status?:(id:string)=>string|undefined;
 route?:Pair[];
 yaw?:number;
 // Only the independent, non-canonical stroll may set a destination.
 choose?:(id:string,p:Pair,action:"mark"|"start"|"walk"|"run")=>boolean;
 close:()=>void;
};
const twoDigits=(v:number)=>String(v).padStart(2,'0');
const hourLabel=(v:number)=>twoDigits(Math.floor(v/60))+':'+twoDigits(v%60);
const townZones=atlas.districts,findZone=(id:string)=>townZones.find(z=>z.id===id)!;
const floorRooms=Object.entries(atlas.list).filter(([,s])=>s.floor)
 .sort(([,a],[,b])=>a.floor!-b.floor!||a.p[0]-b.p[0]).map(([id])=>id);
const mapTitles:Record<string,string>={station:'青庭站',bakery:'小麦之家',bookstore:'书店',cinema:'电影院',supermarket:'超市',cafe:'咖啡厅',convenience:'便利店',park:'小镇公园',farmstand:'蔬菜摊'};
const ordinary=['schoolhouse',...Object.keys(atlas.list).filter(id=>!floorRooms.includes(id))];
const floorName=(f:number)=>['','一楼','二楼','屋顶'][f];

export function mountAtlas(holder:HTMLElement,view:AtlasView){
 const mapStops=new Map<string,Stop>(Object.entries(atlas.list).map(([key,item])=>
  [key,{...item,name:nameOf(key),opens:places[key]?.opens}]));
 mapStops.set('schoolhouse',{p:atlas.schoolhouse,name:'教学楼',zone:'campus',min:1,symbol:'school'});
 const spotAt=(id:string)=>mapStops.get(id)!;
 const here=()=>view.here;
 const position=view.position;
 function mapPage(){
  const nav=[{id:'all',name:'全镇',symbol:'all'},...townZones].map(d=>`<button data-zone="${d.id}">${mapIcon(d.symbol)}<span>${d.name}</span>${mapIcon('reveal')}</button>`).join('');
  const labels=townZones.map(d=>`<button class="district" data-district="${d.id}"><i>${mapIcon(d.symbol)}</i><span>${d.name}</span></button>`).join('');
  const spots=ordinary.map(id=>{
   const spot=spotAt(id),mine=id===here()||id==='schoolhouse'&&floorRooms.includes(here());
   return `<button class="poi${mine?' here':''}" data-spot="${id}" aria-label="${spot.name}${mine?'，澪在这里':''}" hidden>
    <i>${mapIcon(spot.symbol)}</i><span>${mapTitles[id]||spot.name}</span></button>`;
  }).join('');
  return `<div class="atlas-surface" aria-label="青庭町地图，可拖动，滚轮或双指缩放">
    <canvas id="terrain" aria-hidden="true"></canvas>
    <div class="edge-light"></div>
    <div class="pins">${labels}${spots}</div>
    <div class="mio-pin${view.yaw===undefined?'':' heading'}" role="img" aria-label="澪的位置" hidden></div>
   </div>
   <header class="map-title"><h1 id="leaf-title" class="clock-label">小镇地图</h1>
    <button class="full-map" data-do="fit" title="回到全镇" aria-label="回到全镇">${compass}<span>青庭町</span></button>
    <span class="locality"></span></header>
   <div class="zoom-readout" role="group" aria-label="地图缩放">
    <button data-do="in" aria-label="放大">${mapIcon('plus')}</button>
    <label><input id="zoom-scale" aria-label="缩放" type="range" min="0" max="1000" step="1" value="0"><i></i><b></b></label>
    <button data-do="out" aria-label="缩小">${mapIcon('minus')}</button>
   </div>
   <div class="atlas-tools">
    <button class="find-me" ${position?'':'hidden'} data-do="locate" title="回到澪的位置" aria-label="回到澪的位置">${mapIcon('target')}</button>
    <button data-do="zones" class="pick-zone" aria-expanded="false" aria-controls="zone-list">${mapIcon('layers')}选区${mapIcon('arrowUp')}</button>
    <div id="zone-list" class="atlas-paper" role="group" aria-label="选择区域" hidden>${nav}</div>
   </div>
   <button class="map-return" data-do="back"><kbd>Esc</kbd>返回</button>
   <span class="map-error" role="status"></span>
   <section id="address" class="atlas-paper" aria-live="polite" hidden></section>`;
 }

 const shadow=holder.shadowRoot??holder.attachShadow({mode:'open'});
 shadow.innerHTML=skin+'<article class="town" id="leaf" tabindex="-1" aria-labelledby="leaf-title">'+mapPage()+'</article>';
 const root=shadow.querySelector<HTMLElement>('#leaf')!;
 const q=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
 const canvas=q<HTMLCanvasElement>('#terrain'),g=canvas.getContext('2d',{alpha:false})!,surface=q('.atlas-surface');
 const zoom=q<HTMLInputElement>('#zoom-scale'),menu=q('#zone-list'),switcher=q('.pick-zone'),title=q('.locality'),card=q('#address');
 const plus=q<HTMLButtonElement>('[data-do="in"]'),minus=q<HTMLButtonElement>('[data-do="out"]'),signalOwner=new AbortController(),signal=signalOwner.signal;
 const on=<K extends keyof HTMLElementEventMap>(el:Window|HTMLElement,k:K,f:(e:HTMLElementEventMap[K])=>void,opt?:AddEventListenerOptions)=>
   el.addEventListener(k,f as EventListener,{signal,...opt});
 const clip=(v:number,a:number,b:number)=>Math.min(Math.max(v,a),b);
 const zonePins=[...root.querySelectorAll<HTMLElement>('[data-district]')],pins=[...root.querySelectorAll<HTMLElement>('[data-spot]')];
 const dist=(a:Pair,b:Pair)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let w=0,h=0,ratio=1,min=1,max=9.5,cam:Camera,drawJob=0,flight=0,settled='',picked='',activeZone='all';
 let usingKeys=false;
 const pos=([x,z]:Pair,c=cam):Pair=>[w/2+(x-c.x)*c.s,h/2+(z-c.y)*c.s];
 const townAt=([x,y]:Pair,c=cam):Pair=>[c.x+(x-w/2)/c.s,c.y+(y-h/2)/c.s];
  function clampView(c:Camera){
    const [x,y,rw,rh]=atlas.spec.extent;
    c.s=clip(c.s,min,max);
    const sw=w/2/c.s,sh=h/2/c.s;
    c.x=clip(c.x,Math.min(x+sw,atlas.center[0]-55),Math.max(x+rw-sw,atlas.center[0]+55));
    c.y=clip(c.y,Math.min(y+sh,atlas.center[1]-55),Math.max(y+rh-sh,atlas.center[1]+55));
    return c;
  }
  const allTown=()=>({x:atlas.center[0],y:atlas.center[1],s:min});
  function zoneView(id:string){
    if(id==='all')return allTown();
    const {focus:[x,y],span:[dx,dy]}=findZone(id);
    const usableW=w*(w<700?.9:.87),usableH=h*(h<460?.67:.76);
    return clampView({x,y,s:Math.max(min*1.78,Math.min(usableW/dx,usableH/dy,max))});
  }
  function resize(){
    const width=surface.clientWidth,height=surface.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
    // ResizeObserver also reports the size just measured at mount. Do
    // not clear that first frame or stop an in-progress zoom to redraw it.
    if(!width||!height||width===w&&height===h&&dpr===ratio)return;
    const old=min;w=width;h=height;ratio=dpr;
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    min=Math.max(Math.min(w/1126,h/790),w/2910,h/2990);max=Math.max(9.6,min*5.4);
    if(!cam||cam.s<=old+.0001)cam=allTown();
    else if(settled&&!picked)cam=zoneView(settled);
    else cam=clampView({...cam,s:cam.s*min/old});
    if(flight)stop();
    measurePins();
    invalidate();
  }
  function invalidate(){if(!signal.aborted&&!drawJob)drawJob=requestAnimationFrame(render)}
  // 只有全镇底图跨页共用。远景和街区仍按视口读，离开时立即释放。
  type Layer={bitmap?:ImageBitmap;release?:()=>void};
  const images=new Map<string,Layer>();
 function discard(key:string){
    const layer=images.get(key);
    if(layer?.release)layer.release();else layer?.bitmap?.close();
    images.delete(key);
 }
 async function decodeLayer(key:string){
    const layer:Layer={};images.set(key,layer);
    try{
      const overview=key==='town'?mapOverview.open():undefined;
      if(overview)layer.release=overview.release;
      const bitmap=await (overview?.image??atlasImage('atlas/'+key+'.webp'));
      if(images.get(key)!==layer){if(!overview)bitmap.close();return}
      layer.bitmap=bitmap;invalidate();
    }catch{
      if(images.get(key)===layer)q('.map-error').textContent='地图图层载入失败：'+key;
    }
 }
 function drawImageAt(key:string,rect:Rect){
    if(!images.has(key))void decodeLayer(key);
    const img=images.get(key)!.bitmap;
    if(!img)return;
    const [x,y,dx,dy]=rect,[u,v]=pos([x,y]),[a,b]=pos([x+dx,y+dy]);
    const l=Math.round(u*ratio),t=Math.round(v*ratio);
    g.drawImage(img,l,t,Math.round(a*ratio)-l,Math.round(b*ratio)-t);
  }
  function paint(){
    const {base,extent,size,rows,columns}=atlas.spec,[x,y,dx,dy]=extent;
    const nw=townAt([0,0]),se=townAt([w,h]);
    g.fillStyle='#6d776d';g.fillRect(0,0,canvas.width,canvas.height);
    const keep=new Set(['town']);
    if(nw[0]<x||nw[1]<y||se[0]>x+dx||se[1]>y+dy){drawImageAt('far',base);keep.add('far')}
    drawImageAt('town',extent);
    if(cam.s/min>1.17&&cam.s*ratio>1.84){
     const startX=Math.max(0,Math.floor((nw[0]-x)/size)),endX=Math.min(columns-1,Math.floor((se[0]-x)/size));
     const startY=Math.max(0,Math.floor((nw[1]-y)/size)),endY=Math.min(rows-1,Math.floor((se[1]-y)/size));
     for(let i=startY;i<=endY;i++)for(let j=startX;j<=endX;j++){
       const key='d'+i+j;
       if(!flight||images.has(key)){keep.add(key);drawImageAt(key,[x+j*size,y+i*size,size,size])}
     }
    }
    for(const key of images.keys())if(!keep.has(key))discard(key);
    canvas.dataset.ready=String([...keep].every(key=>images.get(key)!.bitmap));
  }
  const marker=q('.mio-pin');
  function drawPosition(){
    marker.hidden=true;
    const overview=cam.s/min<1.54;
    if(!position||overview&&(!view.choose||!view.route?.length))return;
    const [u,v]=pos(position);
    g.save();g.scale(ratio,ratio);
    if(view.route?.length){
      g.beginPath();g.moveTo(u,v);
      for(const p of view.route)g.lineTo(...pos(p));
      g.lineJoin='round';g.lineCap='round';
      g.strokeStyle='#412a42bd';g.lineWidth=5;g.stroke();
      g.strokeStyle='#ffdf9e';g.lineWidth=3;g.setLineDash([5,6]);g.stroke();
      if(view.choose){
       const [x,y]=pos(view.route.at(-1)!);
       g.setLineDash([]);g.translate(x,y);g.rotate(Math.PI/4);
       g.fillStyle='#ffda8d';g.strokeStyle='#4a3445';g.lineWidth=2;
       g.fillRect(-5,-5,10,10);g.strokeRect(-5,-5,10,10);
      }g.setLineDash([]);
    }
    g.restore();
    // A route can pass right over an entrance. The live mark sits above
    // its pin but never steals the place's pointer or keyboard target.
    if(!here()||overview){
      marker.hidden=false;
      marker.style.left=u+'px';marker.style.top=v+'px';
      if(view.yaw!==undefined)marker.style.setProperty('--facing',view.yaw+'rad');
    }
  }
  const pointOf=(id:string)=>spotAt(id).p;
  const priority=['schoolhouse','station','studio','room','river','bakery','inaho','paddies','park','mill','bookstore','field','gymnasium','school','cinema','lumber','supermarket','ajisai','street','commerce','cafe'];
  const spotDistances=new Map<string,number>();
  function measurePins(){
   for(const b of pins){
     const id=b.dataset.spot!;
     const size=w<700||h<480?15:clip(w*.012,17,24);
     spotDistances.set(id,Math.ceil((mapTitles[id]||spotAt(id).name).length*size*1.08+14));
   }
  }
  const overlap=([l,t,r,b]:Rect,[a,c,d,e]:Rect)=>l<d&&a<r&&t<e&&c<b;
  function noPlace(){
    const visual=(s:HTMLElement):Rect=>{const r=s.getBoundingClientRect();return [r.left-7,r.top-6,r.right+7,r.bottom+6]};
    return [q('.map-title'),q('.map-return'),q('.zoom-readout'),q('.atlas-tools'),...(card.hidden?[]:[card])].map(visual);
  }
  function labels(){
    const factor=cam.s/min,overview=factor<1.54,mini=w<700||h<480;
    const level=overview?0:factor<2.35||cam.s<1.32?1:2;
    const near=zoneAt([cam.x,cam.y]);
    const region=overview?'all':settled&&settled!=='all'?settled:near.id;
    if(activeZone!==region){
      activeZone=region;title.textContent=overview?'':findZone(region).name;
    }
    root.dataset.level=String(level);root.dataset.zone=region;
    for(const b of zonePins){
      const d=findZone(b.dataset.district!),[sx,sy]=pos(d.p);
      if(!overview){b.hidden=true;continue}
      let x=sx,y=sy;
      if(w<680&&h>w*1.05){
       const kx=(d.p[0]-atlas.center[0])/1126,ky=(d.p[1]-atlas.center[1])/790;
       y+=ky*Math.min(h*.17,126)*(1-(factor-1)*1.6);
       x+=kx*14;
       if(w<378&&d.id==='market'){x+=19;y+=4}
       if(w<378&&d.id==='mill')y-=8;
      }
      b.hidden=x<-20||x>w+20||y<0||y>h;
      if(!b.hidden){
       const half=mini?d.name.length*(w<480?8.6:11.1)+7:94;
       b.style.left=clip(x,half,w-half)+'px';b.style.top=clip(y,mini?61:92,h-(mini?60:80))+'px';
      }
    }
    if(!level){for(const b of pins)b.hidden=true;return}
    const taken=noPlace();
    const diameter=mini?32:clip(.026*w,36,51),radius=diameter/2,letter=mini?22:30;
    const visible=[];
    for(const b of pins){
      const id=b.dataset.spot!,spot=spotAt(id),[x,y]=pos(spot.p);
      const own=b.classList.contains('here');
      if(spot.zone!==region&&settled&&settled!=='all'&&!own&&(mini||x<w*.08||x>w*.92||y<h*.13||y>h*.85)){b.hidden=true;continue}
      if((spot.min>level&&!own&&id!==picked)||x<radius+2||x>w-radius-2||y<radius+2||y>h-radius-2||picked&&floorRooms.includes(picked)&&id==='schoolhouse'){b.hidden=true;continue}
      const iconArea:Rect=[x-radius-4,y-radius-4,x+radius+4,y+radius+4];
      const i=priority.indexOf(id),score=(id===picked?-200:own?-90:0)+(spot.zone===region?0:12)+(i<0?28:i)+spot.min*16;
      visible.push({id,b,x,y,score,iconArea});
    }
    visible.sort((a,b)=>a.score-b.score);
    for(const {id,b,x,y,iconArea} of visible){
      b.hidden=id!==picked&&taken.some(area=>overlap(area,iconArea));
      if(b.hidden)continue;
      taken.push(iconArea);
      b.style.left=x+'px';b.style.top=y+'px';
      b.setAttribute('aria-pressed',id===picked?'true':'false');
    }
    if(position&&!marker.hidden){
      const [u,v]=pos(position);
      taken.push([u-17,v-17,u+17,v+17]);
    }
    for(const {id,b,x,y} of visible){
      if(b.hidden)continue;
      const m=spotDistances.get(id)!/2,offset=radius+5+letter/2;
      const trial:[string,number,number][]=[['below',x,y+offset],['above',x,y-offset],['right',x+radius+6+m,y],['left',x-radius-6-m,y]];
      let dir='none',offsetX=0;
      for(const side of [-1,1]){
        if(m>20)trial.push(['below',x+side*(m-17),y+offset],['above',x+side*(m-17),y-offset]);
      }
      for(const [orientation,u,v] of trial){
       const bounds:Rect=[u-m,v-letter/2,u+m,v+letter/2];
       if(bounds[0]<4||bounds[1]<6||bounds[2]>w-4||bounds[3]>h-4||taken.some(a=>overlap(a,bounds)))continue;
       taken.push(bounds);dir=orientation;if(orientation==='below'||orientation==='above')offsetX=u-x;break;
      }
      b.dataset.label=dir;b.style.setProperty('--slide',offsetX+'px');
    }
  }
  function positionCard(){
    if(!picked||card.hidden)return;
    const [x,y]=pos(pointOf(picked)),boxW=card.offsetWidth,boxH=card.offsetHeight,margin=w<680?12:24;
    const below=y-boxH-32<(h<500?22:72)&&y+36+boxH<h-34;
    const l=clip(x-boxW/2,margin,w-margin-boxW);
    const t=clip(below?y+32:y-32-boxH,Math.min(80,h-boxH-75),h-boxH-68);
    card.style.left=l+'px';card.style.top=t+'px';
    card.style.setProperty('--tip',clip(x-l,22,boxW-22)+'px');
    card.classList.toggle('under',below);
    card.classList.toggle('loose',Math.abs((below?t-32:t+boxH+32)-y)>10);
    if(picked==='pin'||floorRooms.includes(picked)){
      const m=q('.room-pin');m.style.left=x+'px';m.style.top=y+'px';
    }
  }
  function render(){
    drawJob=0;if(signal.aborted||!w||!h)return;
    paint();drawPosition();positionCard();labels();
    const value=Math.log(cam.s/min)/Math.log(max/min);
    zoom.value=String(Math.round(value*1000));
    zoom.parentElement!.style.setProperty('--z',String(value));
    plus.disabled=cam.s>=max-.0001;minus.disabled=cam.s<=min+.0001;
  }
 function stop(){
   if(flight)cancelAnimationFrame(flight);
   flight=0;delete root.dataset.flying;
 }
 function fly(next:Camera,ms=490,done?:()=>void){
   stop();const from=cam,dest=clampView(next);
   const finish=()=>{cam=dest;flight=0;delete root.dataset.flying;done?.();invalidate()};
   if(reduced||ms===0){finish();return}
   const ms0=performance.now(),scaleDelta=Math.log(dest.s/from.s);
   // 跨区先退少许再靠近；同地缩放不改变中心。
   const rise=clip(Math.hypot(from.x-dest.x,from.y-dest.y)*Math.min(from.s,dest.s)/w-.42,0,1)*.34;
   function animate(now:number){
    const p=clip((now-ms0)/ms,0,1);
    if(p>=1){finish();return}
    const t=p*p*(3-2*p);
    cam=clampView({x:mix(from.x,dest.x,t),y:mix(from.y,dest.y,t),s:from.s*Math.exp(scaleDelta*t-rise*Math.sin(Math.PI*t))});
    if(drawJob)cancelAnimationFrame(drawJob);render();
    flight=requestAnimationFrame(animate);
   }
   root.dataset.flying='';flight=requestAnimationFrame(animate);
 }
 function menuOpen(show:boolean){
   if(show)unpick();
   menu.hidden=!show;switcher.setAttribute('aria-expanded',String(show));
   if(show){
    for(const b of menu.querySelectorAll('button'))b.setAttribute('aria-current',String(b.dataset.zone===activeZone));
    if(usingKeys)menu.querySelector<HTMLElement>('[aria-current=true]')?.focus({preventScroll:true});
   }
 }
 function unpick(){
   if(!picked)return;
   picked='';card.hidden=true;card.replaceChildren();q('.room-pin')?.remove();delete root.dataset.selected;invalidate();
 }
 function dismiss(){unpick();menuOpen(false)}
 function jump(id:string){
   dismiss();settled=id;fly(zoneView(id),575);
 }
 function zoomAt(focus:Pair,s:number,animate=false,from=cam,anchor=townAt(focus,from)){
   stop();dismiss();settled='';
   s=clip(s,min,max);
   const dest=s<=min+.0001?allTown():clampView({x:anchor[0]-(focus[0]-w/2)/s,y:anchor[1]-(focus[1]-h/2)/s,s});
   if(animate)fly(dest,275);
   else{cam=dest;invalidate()}
 }
 function pickPlace(id:string,move=false){
   stop();dismiss();
   const item=spotAt(id),school=id==='schoolhouse',mine=id===here(),zone=findZone(item.zone);
   const back=item.floor?`<button class="address-back" data-spot="schoolhouse" aria-label="返回教学楼">${mapIcon('back')}</button>`:'';
   const close=`<button class="address-close" data-do="dismiss" aria-label="关闭地点">${mapIcon('close')}</button>`;
   const rooms=floorRooms.map(key=>{
    const room=spotAt(key);return `<button data-room="${key}" ${key===here()?'class="mine"':''}><small>${floorName(room.floor!)}</small>${room.name}${key===here()?mapIcon('target'):mapIcon('reveal')}</button>`;
   }).join('');
   const hours=item.opens?`<div class="hours">${mapIcon('time')}<time>${item.opens.map(hourLabel).join(' – ')}</time></div>`:'';
   const detail=school?`<div class="floors">${rooms}</div>`:
   `<div class="whereabouts">${item.floor?'教学楼 · '+floorName(item.floor):zone.name}${mine?'<span>澪在这里</span>':''}</div>${hours}`;
   const travel=view.choose&&!school&&!mine?`<div class="directions">
     <button data-do="mark" title="沿路标自己走">${mapIcon('target')}只指路</button>
     ${id==='pin'?'':'<button data-do="start" title="直接在这个地点重新出发">在此出发</button>'}
     <button data-do="walk">步行前往</button><button data-do="run">跑步前往</button>
   </div><div class="note" role="status"></div>`:'';
   const show=()=>{
    picked=id;root.dataset.selected=id;
    if(item.floor||id==='pin')q('.pins').insertAdjacentHTML('beforeend',`<i class="room-pin ${mine?'here':''}">${mapIcon(item.symbol)}</i>`);
    card.innerHTML=`<header>${back}<h2>${item.name}</h2>${close}</header>${detail}${travel}`;
    const status=view.status?.(id);
    if(status&&status!=='开放中'){
     const note=document.createElement('div');note.className='note';note.textContent=status;card.append(note);
    }
    card.hidden=false;positionCard();invalidate();
    if(usingKeys)card.querySelector<HTMLElement>('.mine,[data-room],.directions button,.address-close')?.focus({preventScroll:true});
   };
   const [x,y]=item.p,[u,v]=pos(item.p);
   const destScale=move?Math.max(min*2.8,Math.min(w/205,h/142,6.7)):cam.s;
   const dx=clip(u,Math.min(170,w/2),Math.max(w-170,w/2)),dy=clip(v,95,h-100);
   const swing=move||school&&h<740;
   const targetX=swing?w/2:dx,targetY=swing&&school?h*.75:swing?h*.57:dy;
   if(swing||Math.abs(dx-u)>1||Math.abs(dy-v)>1){
     settled='';fly({x:x-(targetX-w/2)/destScale,y:y-(targetY-h/2)/destScale,s:destScale},move?550:250,show);
   }else show();
 }
 function locate(pin={here:here(),position} as Pick<AtlasView,'here'|'position'>){
  if(pin.here)pickPlace(pin.here,true);
  else if(pin.position){
   dismiss();settled='';
   const [x,y]=pin.position;fly({x,y,s:Math.max(min*2.8,Math.min(w/205,h/142,6.7))});
  }
 }
 function retreat(){
   if(!back())view.close();
 }
 function act(data:DOMStringMap){
  if(data.zone||data.district){
   const id=data.zone||data.district;
   jump(id!);
   if(usingKeys)switcher.focus({preventScroll:true});
   return;
  }
  if(data.spot||data.room){
    const id=data.spot||data.room;
    if(id===picked)unpick();else pickPlace(id!);return;
  }
  switch(data.do){
    case 'zones':stop();menuOpen(menu.hidden);break;
    case 'dismiss':unpick();break;
    case 'locate':locate();break;
    case 'back':retreat();break;
    case 'mark':case 'start':case 'walk':case 'run':
     if(view.choose?.(picked,pointOf(picked),data.do))view.close();
     else{q('.note').textContent='这里不能落脚。请在附近的空地再选一次。';invalidate()}
     break;
    case 'fit':jump('all');break;
    case 'in':case 'out':zoomAt([w/2,h/2],cam.s*(data.do==='in'?1.62:1/1.62),true);break;
  }
 }
 function backOverlay(keyboard=false){
   if(!menu.hidden){
     menuOpen(false);
     if(keyboard)switcher.focus({preventScroll:true});
   }else if(picked&&spotAt(picked).floor){
     pickPlace('schoolhouse');
   }else if(picked){
     const id=picked;unpick();
     if(keyboard)q(`[data-spot="${id}"]`)?.focus({preventScroll:true});
   }else return false;
   return true;
 }
 function back(){
   if(backOverlay(usingKeys))return true;
   // 按视图层级退回，不把每次滚轮和拖动都算作一层。
   if(settled==='all'&&flight)return false;
   if(!settled&&activeZone!=='all'&&cam.s>zoneView(activeZone).s+.0001){
     jump(activeZone);return true;
   }
   if(flight||cam.s>min+.0001){jump('all');return true}
   return false;
 }
 function keys(e:KeyboardEvent){
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return false;
  const k=e.key;
  if(k==='Escape'){
   retreat();
  }else if(e.target===zoom&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(k))return false;
  else if(!menu.hidden&&['ArrowUp','ArrowDown'].includes(k)){
   const choices=[...menu.querySelectorAll('button')],i=choices.indexOf(shadow.activeElement as HTMLButtonElement);
   choices[(i+choices.length+(k==='ArrowUp'?-1:1))%choices.length]!.focus();
  }else if(k==='0'||k==='Home')jump('all');
  else if(k==='+'||k==='=')act({do:'in'});
  else if(k==='-'||k==='_')act({do:'out'});
  else if(k.startsWith('Arrow')){
    settleMotion();const dx=k==='ArrowLeft'?-1:k==='ArrowRight'?1:0,dy=k==='ArrowDown'?1:k==='ArrowUp'?-1:0;
    cam=clampView({...cam,x:cam.x+dx*67/cam.s,y:cam.y+dy*67/cam.s});invalidate();
  }else return false;
  e.preventDefault();return true;
 }
 function settleMotion(){stop();dismiss();settled=''}
 const fingers=new Map<number,Pair>(),centerOf=(a:Pair,b:Pair):Pair=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
 let gesture:{cam:Camera;center:Pair;anchor:Pair;span:number}|null=null,moved=false,draggedAt=-500;
 let lastTap:{time:number;at:Pair}|null=null;
 function startGesture(){
  if(fingers.size===0){gesture=null;return}
  const [a,b]=fingers.values();if(!a)return;
  const center=b?centerOf(a,b):a;
  gesture={cam,center,anchor:townAt(center),span:b?Math.max(1,dist(a,b)):0};
 }
 on(surface,'pointerdown',e=>{
   if(e.button!==0||fingers.size>=2)return;
   stop();if(!fingers.size)moved=false;
   fingers.set(e.pointerId,[e.clientX,e.clientY]);startGesture();
   if(e.pointerType==='touch')(e.target as Element).setPointerCapture(e.pointerId);
   if(fingers.size===2){settleMotion();moved=true;lastTap=null}
 });
 on(window,'pointermove',e=>{
  if(!fingers.has(e.pointerId)||!gesture)return;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);
  const [a,b]=fingers.values();if(!a)return;
  const mid=b?centerOf(a,b):a;
  if(!moved&&dist(mid,gesture.center)<5)return;
  if(!moved){settleMotion();moved=true;surface.classList.add('panning');surface.setPointerCapture(e.pointerId)}
  if(b)zoomAt(mid,gesture.cam.s*dist(a,b)/gesture.span,false,gesture.cam,gesture.anchor);
  else{
    const c=gesture.cam;
    cam=clampView({s:c.s,x:c.x-(mid[0]-gesture.center[0])/c.s,y:c.y-(mid[1]-gesture.center[1])/c.s});invalidate();
  }
 });
 function endGesture(e:PointerEvent){
  if(!fingers.has(e.pointerId))return;
  fingers.delete(e.pointerId);
  if(moved)draggedAt=performance.now();
  if(!fingers.size)surface.classList.remove('panning');
  startGesture();
 }
 on(window,'pointerup',endGesture);on(window,'pointercancel',endGesture);
 on(window,'blur',()=>{fingers.clear();gesture=null;surface.classList.remove('panning')});
 on(surface,'click',e=>{
   const now=performance.now();
   if(e.detail!==0&&moved&&now-draggedAt<340){e.preventDefault();e.stopPropagation();return}
   if((e.target as Element).closest('button')){lastTap=null;return}
   const at:Pair=[e.clientX,e.clientY];
   if(lastTap&&now-lastTap.time<350&&dist(at,lastTap.at)<24){zoomAt(at,cam.s*1.9,true);lastTap=null}
   else{
    lastTap={time:now,at};
    if(view.choose&&cam.s/min>=1.54&&!picked&&menu.hidden){
      const p=townAt(at);
      mapStops.set('pin',{p,name:nameOf('pin'),zone:zoneAt(p).id,symbol:'target',min:1});
      pickPlace('pin');
    }else dismiss();
   }
 },{capture:true});
 on(surface,'wheel',e=>{
   e.preventDefault();
   const factor=e.deltaMode===1?16:e.deltaMode===2?h:1;
   const amount=clip(e.deltaY*factor,-295,295);
   zoomAt([e.clientX,e.clientY],cam.s*Math.exp(-amount*(e.ctrlKey?.009:.00212)));
 },{passive:false});
 on(zoom,'input',()=>zoomAt([w/2,h/2],min*(max/min)**(+zoom.value/1000)));
 on(root,'pointerdown',()=>{usingKeys=false});
 on(root,'click',e=>{
   const button=(e.target as Element).closest('button');
   if(button&&!button.disabled)act(button.dataset);
 });
 on(root,'keydown',e=>{usingKeys=true;if(keys(e))e.stopPropagation()});
 on(root,'contextmenu',e=>{e.preventDefault();e.stopPropagation();retreat()});
 void decodeLayer('town');
 const observer=new ResizeObserver(resize);observer.observe(surface);
 resize();
 root.focus({preventScroll:true});
 return {back,locate,dispose(){
   stop();signalOwner.abort();observer.disconnect();cancelAnimationFrame(drawJob);for(const key of images.keys())discard(key);canvas.width=canvas.height=0;shadow.replaceChildren();
 }};
}
