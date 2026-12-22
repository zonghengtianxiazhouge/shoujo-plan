/* 窗风 06 · 青庭町时景窗。固定景片、滑行车厢和独立表针。预览不写游戏时间。
   画布 800 × 488，表轴 (400,244)。*/
import { dialNumber } from './wind-digits.ts';

type Dial={hour:number;minute:number;seconds:number;speed:number;phase:number;trainSpeed:number;moon:boolean;clock?:boolean};
export const townWindow=(()=>{
 const scenes=new Map<string,string>();
 const repeat=(n:number,f:(i:number)=>string)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const colours={
   day:['#263f68','#5387c6','#bed9ee','#ffe6c6','#fce2ba','#a19cb1','#787fa0','#576888','#3d526f','#2a3c58','#b9cbd6','#536c8e','#233857','#fff8e9','#ffe9c0'],
   dusk:['#353356','#906c9c','#f29e88','#ffe4a2','#f9d092','#bc8191','#976f8e','#755c82','#514a6e','#33304f','#eca37e','#946986','#332e58','#ffe1b2','#ffe589'],
   moon:['#111733','#303a6a','#756799','#fb9b83','#e7898a','#886488','#705477','#48466d','#323954','#202a42','#996988','#4d4f80','#202845','#d3cbf1','#ffcf87']
 } as const;
 function scenery(kind:keyof typeof colours){
  const saved=scenes.get(kind);if(saved)return saved;
  const night=kind==='moon',sunset=kind==='dusk';
  const [high,blue,middle,light,haze,hill1,hill2,hill3,pine,roof,water,river,deep,cream,lit]=colours[kind];
  const [sx,sy]=night?[481,142]:sunset?[461,233]:[477,161];
  let seed=1879;
  const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646;
  const pick=<T>(arr:T[])=>arr[Math.floor(rand()*arr.length)]!;
  const line=(x:number,y:number,w:number,h:number,colour:string,op=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${colour}" opacity="${op}"/>`;
  function ridge(levels:number[],col:string,rough:number){
   let d=`M0 ${levels[0]}`;
   for(let i=1;i<levels.length;i++){
    const a=levels[i-1]!,b=levels[i]!,step=800/(levels.length-1);
    for(let j=1;j<=13;j++)d+=`L${Math.round(step*(i-1+j/13))} ${Math.round(a+(b-a)*j/13+rough*(rand()-.5))}`;
   }
   return `<path d="${d}V335H0Z" fill="${col}"/>`;
  }
  function roofs(first:number,last:number,y:number,fall:number,scale:number,far=false){
   let body='';
   for(let x=first;x<last;){
    const w=Math.round(9+rand()*18),h=Math.round(6+rand()*14),b=Math.round(y+fall*(x-first)/(last-first)+(rand()-.5)*7);
    const r=far?hill3:roof,c=night?pick([pine,hill3,roof]):pick([cream,hill1,haze,hill2,cream]);
    const windows=repeat(Math.floor(w/5),j=>line(2+j*5,3,2.4,3,night&&rand()>.26?lit:r,night?.9:.72));
    body+=`<g transform="translate(${x} ${b}) scale(${scale})">
      ${line(0,0,w,h,c)}${line(0,0,w,.9,lit,.8)}${line(0,1,.41*w,h,r,.3)}
      <path d="M-2 .2L3 -4H${w-4}L${w+2} .2Z" fill="${r}"/>
      ${windows}${h>13?line(2,9,w*.52,2.4,r,.58):''}
    </g>`;
    x+=Math.max(5,Math.round((w+rand()*6-1)*scale));
   }
   return `<g opacity="${far?.6:1}">${body}</g>`;
  }
  // Slender cedars on the near bank, rounded deciduous crowns further uphill.
  function trees(first:number,last:number,y:number,slope:number,scale:number){
   let d='';
   for(let x=first;x<last;x+=5+Math.round(rand()*6)){
    const base=Math.round(y+(x-first)*slope/(last-first)),h=Math.round((5+16*rand())*scale),r=3+Math.round(rand()*6);
    const shade=pick([pine,roof,hill3,pine]);
    if(h>11&&rand()>.48){
     d+=`<path fill="${shade}" d="M${x-r} ${base+5}l4 -10h-2l${r-2} -${h} 4 ${h-2}h-2l5 12Z"/>`;
    }else{
     d+=`<g transform="translate(${x} ${base}) scale(${(r/8).toFixed(2)} ${(h/14).toFixed(2)})">
      <path fill="${shade}" d="M-9 10V-6l2-2q-1-5 3-5 2-6 6-2l2 1q4 0 3 3 4 2 2 6l2 3V10Z"/>
      <path fill="${hill2}" opacity=".58" d="M-6-10q-2-2 2-3 3-5 6-2L0-12l-2-1Z"/></g>`;
    }
   }
   return d;
  }
  function roofline(x:number,y:number,s:number,style=0){
   const illum=night||sunset;
   const pale=night?hill3:pick([cream,water,hill1,haze,hill2]),front=night?pine:pick([hill1,hill2,cream]);
   const windows=repeat(3,j=>line(7+j*5,2,3.5,4.3,illum&&rand()>.32?lit:roof,illum?.97:.72));
   return `<g transform="translate(${x} ${y}) scale(${s})">
   <path d="M0 0h25v15H0Z" fill="${pale}"/>
   <path d="M-1 0l6-6 6 6v15H-1Z" fill="${front}"/>
   <path d="M-3 0l8-8h16l7 8H11L5-6 0 0Z" fill="${roof}"/>
   <path d="M5-8h16l7 7H12Z" fill="${style?hill3:pine}"/>
   <path d="M5-8h16l6 6M0 7h26" stroke="${lit}" stroke-opacity="${night?.35:.74}" stroke-width=".75"/>
   <path d="M-3 8h31" stroke="${roof}" stroke-width="2.1"/>
   <g transform="translate(5 0) scale(.84 1)">${windows}</g>
   ${line(2,2,4,4,illum?lit:pine)}
   ${line(3,10,4,5,roof)}${line(13,10,8,3.5,illum&&style?lit:pine)}
   ${style?`<path d="M14-9v-6m-3 2h8m-6-2h4" fill="none" stroke="${roof}" stroke-width=".86"/>`:''}
   </g>`;
  }
  function clouds(x:number,y:number,w:number,h:number,opacity:number){
   return `<g transform="translate(${x} ${y}) scale(${w} ${h})" opacity="${opacity}">
    <path d="M0 26c19-1 30-8 46-6C53 13 61 11 70 13c5-11 17-12 24-9C110-8 129-8 143 8c7-5 19-2 24 4 6-2 14-1 18 5 15 0 28 3 36 6l40 3-76-.2-25 2H45Z" fill="url(#vapour)"/>
    <path d="M32 25c30-2 42-5 63-3l72-1-33 2Zm-21 6 116 .6-75 2Zm127 1 94-2-68 4ZM65 38l92-2-45 3Z" fill="${cream}" opacity=".87"/>
    <path d="M0 27Q18 25 40 22L0 29Zm71-14Q80 1 93 5Q107-6 117-4q-12 3-23 14-13-4-23 3" fill="${cream}"/>
   </g>`;
  }
  const cloudwork=clouds(155,120,.81,.74,.57)+clouds(413,177,1.15,.81,.8)+clouds(15,173,1.42,1.16,.95)+clouds(274,198,.94,.61,.79)+clouds(386,215,.59,.32,.63)+clouds(487,115,.89,.57,.5);
  const wisps=`<g fill="${cream}" opacity="${night?.24:.6}">
   <path d="M193 137q54-1 83-9c33-9 50-3 77-8q-26 7-56 7-27 10-104 10M342 111q21-5 41-6l23-2q-37 6-64 8M409 188l96-7-41 5ZM309 214l106-6-21 4-71 5Z"/>
   <path d="M538 134q25 0 39-3l22 2-51 3ZM182 193q36-6 49-2l29-1-29 5Z"/>
  </g>`;
  const birds=`<g fill="none" stroke="${night?cream:deep}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.45" opacity=".86">
    <path d="M327 161q7-.1 9 5 2-4 9-6m6-14q5 .7 6 4 2-5 8-5m-54 28q4-.4 5 3 1-3 6-4"/>
  </g>`;
  const glints=repeat(60,()=>{const x=199+Math.floor(rand()*405),y=40+Math.floor(rand()*187);
    return `<circle cx="${x}" cy="${y}" r="${pick([.55,.8,1,1.2])}" fill="#fffbea" opacity="${pick([.41,.63,.87])}"/>`});
  const mountains=ridge([255,232,238,203,226,206,233,239,248,243,233,247,230,241,210,223,207,238,255],hill1,4)
    +ridge([258,246,253,243,243,222,247,241,264,254,269,256,255,248,236,237,207,245,253],hill2,5)
    +ridge([251,275,274,253,248,266,267,284,279,295,278,269,267,244,253,259,228],hill3,5)
    +ridge([275,258,244,262,256,272,269,284,304,289,280,279,253,265,240,258,265],pine,6);
  const town=roofs(60,356,249,39,.79,true)+roofs(440,739,285,-45,.74,true)
    +trees(65,279,260,34,.93)+trees(487,716,287,-38,1)
    +roofs(100,365,269,31,.99)+roofs(420,704,299,-26,.96)
    +trees(74,359,274,30,.66)+trees(431,732,305,-28,.67)
    +roofs(135,338,275,25,1.05)+roofs(485,664,293,-16,1.01);
  const facades=([
    [131,274,.93],[158,265,1.15,1],[177,276,1],[213,262,.7,1],[228,271,.82],[241,280,1.05],[263,273,.85,1],[281,287,.8],
    [313,283,.8,1],[334,290,.61],[355,295,.54],[389,303,.37],[420,296,.41],[435,293,.5,1],[467,286,.7],
    [487,283,.94,1],[511,274,.88],[533,278,.78],[550,271,.93,1],[574,264,1.13],[590,271,1],[622,265,1.07,1],[650,261,.87]
   ] as [number,number,number,number?][]).map(row=>roofline(...row)).join('');
  const bellTower=`<g transform="translate(302 282)">
   <path fill="${night?hill3:cream}" d="M-10 15V-19H10V15ZM-22 15V4H26V15Z"/>
   <path fill="${pine}" d="M-10-19H-2V15H-10ZM-21 4l6-7H23l4 7H10V0H-7v4Z"/>
   <path d="M-14-19L-6-24 0-44 6-24 14-19Z" fill="${roof}"/><path d="M0-44 6-24 13-20H2Z" fill="${hill2}"/>
   <path d="M0-44v-7" stroke="${roof}" stroke-width="1.4"/>
   <circle cx="3" cy="-11" r="4.1" fill="${lit}" stroke="${roof}" stroke-width="1.2"/>
   <path d="M3-14v3l2 1m-1 8v7m-8-7v7" stroke="${roof}" stroke-width="1"/>
   <path fill="${night?lit:pine}" d="M-19 6h5v5h-5Zm8 0h5v5h-5ZM1 13V8C1 4 6 4 6 8v5Zm11-7h5v5h-5Zm8 0h4v5h-4Z"/>
   <path d="M-6 1H8M-7-18H9M-7-4H9M1-44l6 20 7 4" stroke="${lit}" stroke-width=".85" opacity=".8"/>
  </g>`;
  const bank=`<path d="M0 277 311 296 373 306 429 305 536 293 800 275V341H0Z" fill="${roof}"/>
   <path d="M0 283l217 6 126 15 36 6 75-5 271-26 75-5v70H0Z" fill="${pine}"/>
   <path d="M0 286 241 296 380 310H416L584 290 800 278V329H0Z" fill="${deep}"/>
   <path d="M285 298 381 309M532 295l-104 13" stroke="${cream}" stroke-width="1.2" stroke-opacity=".66"/>`;
const reeds=repeat(145,()=>line(60+Math.floor(rand()*674),314+Math.floor(rand()*96),2+Math.floor(rand()*25),pick([.65,1,1.4]),pick([hill2,cream,light,river,deep,roof]),pick([.18,.35,.5])));
  const pathOfLight=repeat(68,i=>{
    const v=i/68,y=316+Math.round(v*118),x=sx+Math.round((rand()-.5)*(24+86*v)),w=2+Math.round(rand()*(11+21*v));
    return line(x-w/2,y,w,pick([.65,1.1,1.6]),lit,Math.round(100*(1-v*.78)*(.55+rand()*.43))/100);
  });
  const reflections=repeat(15,j=>{
   const x=134+j*40+Math.round(rand()*10);
   return `<g opacity="${pick([.17,.24,.27,.33])}">${repeat(12,i=>line(x+Math.round((rand()-.5)*15),310+i*3,3+Math.round(rand()*22),2,pick([roof,pine,light,lit])))}</g>`;
  });
  const waterline=`<path d="M0 309H800V488H0Z" fill="url(#waterfield)"/>${reflections}
    <path fill="${roof}" opacity=".48" d="M0 309H800V339L680 331 619 325 491 318 508 315 431 312 410 309H374L174 328 0 352Z"/>
    <path d="M0 316H800M68 352H257M610 348H738M176 382H273" stroke="${haze}" stroke-width=".95" opacity=".54"/>
    <ellipse fill="url(#lightPool)" cx="${sx}" cy="337" rx="102" ry="114"/>${reeds}${pathOfLight}`;
  const bridge=`${repeat(7,i=>`<g transform="translate(${108+i*96} 0)">
   <g fill="${roof}"><path d="M-7 335h14l3 39h-20Z"/><path d="M-10 367h20l3 8h-26Z"/></g>
   <path fill="${hill2}" d="M-7 340h4l-2 27h-4Z"/><path d="M-10 338H11v6H-10Z" fill="${deep}"/>
   <path d="M-10 368H6" stroke="${lit}" stroke-opacity=".5"/>
   <path d="M-15 378h26m-17 4h24m-26 4H5m-13 5H9m-13 6h8" stroke="${deep}" stroke-width="2" opacity=".77"/>
   <path d="M-22 375h46m-52 8h17" stroke="${cream}" stroke-width=".95" opacity=".8"/>
   </g>`)}
   <path fill="${deep}" d="M0 326H800V342H0Z"/>
   <path fill="${hill3}" d="M0 328H800V337H0Z"/>
   <path d="M0 326H800M32 339H750" stroke="${lit}" stroke-width="1.2" opacity=".85"/>
   <path d="${repeat(52,i=>`M${i*16} 337l8-8 8 8`)}" fill="none" stroke="${roof}" stroke-width="2"/>
   <path d="${repeat(7,i=>`M${108+i*96} 326v-46m-5 6h12m-7 6l6-6`)}" stroke="${deep}" stroke-width="1.6"/>
   <path d="M12 286${repeat(8,()=>`q48 8 96 0`)}M12 292H780" stroke="${roof}" stroke-width=".9" fill="none"/>`;
  const pole=(x:number,y:number)=>`<g transform="translate(${x} ${y})">
   <path d="M-1.7 0H1.7L2.6 132H-2.6Z" fill="${deep}"/>
   <path d="M-17 12H16M-10 23H13M-11 9v-3M10 9v-3M3 9v-3" stroke="${deep}" stroke-width="3.5"/>
   <path d="M2 1v102M-16 11H16" stroke="${lit}" stroke-width=".9" opacity=".65"/>
   <path d="M-16 15l15 13 16-13" stroke="${deep}" stroke-width="1.5" fill="none"/>
   <path d="M-6 36H4v18H-6Z" fill="${roof}"/></g>`;
  const wings=`<g>${pole(129,203)}${pole(696,186)}
   <path d="M-4 186Q47 216 119 210Q189 252 274 245M-6 175Q48 210 139 210Q186 253 254 252M542 227Q614 242 687 193Q767 212 805 181M537 233Q612 255 707 193Q768 228 807 192" stroke="${deep}" stroke-width="1.35" fill="none"/>
   <path d="M-8 178Q54 209 139 208M712 192Q777 207 798 189" stroke="${cream}" stroke-width=".9" fill="none"/>
   </g>`;
  const heavenlyBody=night?`<path d="M${sx} ${sy-22}a23 23 0 1 0 20 34 24 24 0 0 1-20-34" fill="#fff4c3"/>`:
    `<circle cx="${sx}" cy="${sy}" r="${sunset?30:20}" fill="#fff9dd"/>`;
  const pane=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 488" width="1600" height="976">
   <defs>
   <linearGradient id="skyfield" x2="0" y2="1"><stop stop-color="${high}"/><stop offset=".38" stop-color="${blue}"/><stop offset=".7" stop-color="${middle}"/><stop offset=".91" stop-color="${light}"/><stop offset="1" stop-color="${haze}"/></linearGradient>
   <linearGradient id="waterfield" x2="0" y2="1"><stop stop-color="${water}"/><stop offset=".41" stop-color="${river}"/><stop offset=".82" stop-color="${deep}"/></linearGradient>
   <linearGradient id="vapour" x2=".1" y2="1"><stop stop-color="${cream}"/><stop offset=".54" stop-color="${light}"/><stop offset="1" stop-color="${middle}"/></linearGradient>
   <radialGradient id="lightPool"><stop stop-color="${lit}" stop-opacity=".66"/><stop offset="1" stop-color="${lit}" stop-opacity="0"/></radialGradient>
   <radialGradient id="aura"><stop offset=".1" stop-color="#fff6cc" stop-opacity=".84"/><stop offset=".28" stop-color="${lit}" stop-opacity=".47"/><stop offset="1" stop-color="${lit}" stop-opacity="0"/></radialGradient>
   <radialGradient id="gossamer"><stop offset=".55" stop-color="white"/><stop offset=".78" stop-color="white" stop-opacity=".86"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
   <linearGradient id="fringe" x1="0" y1="0" x2="1" y2="0">
    <stop stop-color="white" stop-opacity="0"/><stop offset=".075" stop-color="white" stop-opacity=".2"/>
    <stop offset=".176" stop-color="white" stop-opacity=".76"/><stop offset=".245" stop-color="white"/>
    <stop offset=".755" stop-color="white"/><stop offset=".824" stop-color="white" stop-opacity=".8"/>
    <stop offset=".925" stop-color="white" stop-opacity=".2"/><stop offset="1" stop-color="white" stop-opacity="0"/>
   </linearGradient>
   <linearGradient id="edge" x2="0" y2="1"><stop offset="0" stop-color="white" stop-opacity="0"/><stop offset=".34" stop-color="white" stop-opacity=".84"/><stop offset=".55" stop-color="white"/><stop offset=".74" stop-color="white" stop-opacity=".85"/><stop offset=".8" stop-color="white" stop-opacity=".41"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
   <mask id="taper"><rect width="800" height="488" fill="url(#fringe)"/></mask>
   <mask id="vista"><rect width="800" y="145" height="258" fill="url(#edge)" mask="url(#taper)"/><circle cx="400" cy="244" r="217" fill="white"/></mask>
   <mask id="celestial"><ellipse cx="400" cy="276" rx="397" ry="93" fill="url(#gossamer)"/><circle cx="400" cy="244" r="217" fill="white"/></mask>
   <mask id="behind"><rect width="800" height="488" fill="white"/><circle cx="400" cy="244" r="217" fill="black"/></mask>
   </defs>
   <g mask="url(#vista)">
   <g mask="url(#celestial)"><path d="M0 17H800V315H0Z" fill="url(#skyfield)"/>
   ${night?glints:''}
   <circle cx="${sx}" cy="${sy}" r="${night?86:144}" fill="url(#aura)"/>
   ${heavenlyBody}
   <g opacity="${night?.27:.89}">${cloudwork}${wisps}</g>${birds}</g>
   ${mountains}${town}${facades}${bellTower}<g mask="url(#behind)">${wings}</g>${bank}${waterline}${bridge}
   </g>
  </svg>`;
  const url=`data:image/svg+xml;utf8,${encodeURIComponent(pane)}`;
  scenes.set(kind,url);
  return url;
 }
const wheelWork=`<defs>
  <linearGradient id="brass" x1="0" y1="0" x2=".93" y2="1">
   <stop stop-color="#916452"/><stop offset=".13" stop-color="#fff9db"/><stop offset=".26" stop-color="#d69f74"/>
   <stop offset=".43" stop-color="#fff6d1"/><stop offset=".53" stop-color="#ae7659"/><stop offset=".72" stop-color="#f6d59c"/>
   <stop offset=".9" stop-color="#fff6dc"/><stop offset="1" stop-color="#936148"/>
  </linearGradient>
  <radialGradient id="patina"><stop offset=".47" stop-color="#302338" stop-opacity="0"/>
   <stop offset=".79" stop-color="#251a32" stop-opacity=".08"/>
   <stop offset=".91" stop-color="#16162b" stop-opacity=".46"/>
   <stop offset="1" stop-color="#141829" stop-opacity=".93"/>
  </radialGradient>
  <linearGradient id="crystal" x1=".3" y1="0" x2=".88" y2="1">
   <stop stop-color="#ffffef" stop-opacity=".22"/><stop offset=".36" stop-color="#fff9ec" stop-opacity=".02"/>
   <stop offset=".365" stop-color="#fff3eb" stop-opacity="0"/><stop offset=".86" stop-color="white" stop-opacity="0"/>
   <stop offset="1" stop-color="#ffebc9" stop-opacity=".15"/>
  </linearGradient>
  <linearGradient id="ivory" x2="0" y2="1"><stop stop-color="#e5bc95"/><stop offset=".49" stop-color="#fff9d7"/><stop offset="1" stop-color="#e3aa71"/></linearGradient>
  <linearGradient id="coach" x2="0" y2="1"><stop stop-color="#eee5d5"/><stop offset=".3" stop-color="#fff4df"/><stop offset=".84" stop-color="#dfc6ab"/><stop offset="1" stop-color="#9b8791"/></linearGradient>
  <linearGradient id="embankment"><stop stop-color="white" stop-opacity="0"/><stop offset=".14" stop-color="white"/><stop offset=".86" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
  <mask id="onBridge"><path d="M18 278H782V331H18Z" fill="url(#embankment)"/></mask>
 </defs>`;
 const casework=`<circle cx="400" cy="244" r="218.5" fill="url(#patina)"/>
   <g fill="none" stroke="url(#brass)">
     <circle cx="400" cy="244" r="217" stroke-width="2.4"/>
     <circle cx="400" cy="244" r="212.5" stroke-width=".75" opacity=".93"/>
     <circle cx="400" cy="244" r="222" stroke-width=".85" opacity=".85"/>
     <path d="M186 167a228 228 0 0 1 191-150m47 0a228 228 0 0 1 191 150M184 316a228 228 0 0 0 179 153m74 0a228 228 0 0 0 179-153" stroke-width="1.1" opacity=".72"/>
   </g>
   <circle cx="400" cy="244" r="215" fill="url(#crystal)"/>
   <path d="M394 17l6-6 6 6-6 6ZM395 471l5-5 5 5-5 5Z" fill="url(#brass)"/>
   <path d="M396 17h8" stroke="white" stroke-width="1"/>`;
 function car(x:number,moon:boolean){
  return `<g transform="translate(${x} 302)">
    <path d="M1 15H98V21H1ZM9 21h17v3H9Zm66 0h17v3H75Z" fill="#172436"/>
    <path d="M4 0h86q5 0 5 4v14H0V4q0-4 4-4" fill="url(#coach)" stroke="#392d46" stroke-width=".95"/>
    <path d="M1.2 13H94v3.2H1.2Z" fill="#c54e31"/>
    <path d="M1 3H94" stroke="#bc6a48" stroke-width="1"/>
    <path d="M13 0v-3h20v3m32 0v-3h11v3" fill="#536078"/>
    ${repeat(12,i=>`<rect x="${3+7.55*i}" y="5" width="5.6" height="6.5" rx=".7" fill="${moon?(i===1||i===10?'#a8876f':'#ffca75'):i%4===0?'#efb977':'#35415d'}"/>`)}
    <path d="M16 3h9.6v14H16ZM69 3h9.6v14H69Z" fill="none" stroke="#655764" stroke-width=".6"/>
    <path d="M2 1.35h90" stroke="#fff9db" stroke-width="1.2"/>
    <path d="M2 13h2v2H2Zm89 0h2v2h-2ZM3 5l3 6h1L5 5Zm41 0l3 6h1l-2-6Z" fill="#fff7c2"/>
    <path d="M7 17h82" stroke="#fff1bf" stroke-width=".8"/>
    <path d="M5 21h82" stroke="#66717b" stroke-width=".88"/>
   </g>`;
 }
 function localTrain(moon:boolean,phase:number,speed:number){
  return `<g mask="url(#onBridge)"><g class="railcar" style="--place:${phase};--trip:${speed?30/speed:0}s">
    <path d="M57 301l-9-5 8-4 9 4-8 5m-6-9h10" stroke="#353049" stroke-width="1.25" fill="none"/>
    ${car(0,moon)}${car(97,moon)}
   </g></g>`;
 }
 const chapter=repeat(60,i=>{
   const big=i%5===0;
   return `<g transform="rotate(${i*6} 400 244)">${big?
    `<path d="M397.5 38h5l-1.25 17-1.25 3-1.25-3Z" fill="#f4c287" stroke="#65432f" stroke-width=".64"/><path d="M398 38h2v18Z" fill="#fff9e0"/>`:
    `<path d="M400 38v${i%5===2||i%5===3?6:7.7}" stroke="#fff5db" stroke-width="1.45" opacity=".89"/>`}</g>`;
 });
 const numbers=`<g class="face-digits" fill="#fff7df" fill-rule="evenodd">${dialNumber("12",400,79)}${dialNumber("3",564,244)}${dialNumber("6",400,408)}${dialNumber("9",236,244)}</g>`;
 function hands(seconds:number,speed:number){
  const arm=(i:number,paths:string)=>{
    const period=[43200,3600,60][i]!;
    return `<g class="sweep arm-${i}" style="--angle:${(seconds%period)*360/period}deg;--lap:${period/(speed||1)}s">${paths}</g>`;
  };
  return `<g class="hands" transform="translate(400 244)">
    ${arm(0,`<path d="M-2 18 -5-8 -6-75 0-108 6-75 5-8 2 18Z" fill="#ffedbe" stroke="#68504b" stroke-width=".8"/>
     <path d="M0-105 0 15-4-4-5-75Z" fill="white"/><path d="M0-105 5-75 4-4 0 15Z" fill="#ceb087"/>`)}
    ${arm(1,`<path d="M-2 25 -3.5-112 0-154 3.5-112 2 25Z" fill="#fffbe4" stroke="#68504b" stroke-width=".8"/>
      <path d="M0-151 3-109 1.4 18H0Z" fill="#d1b491"/>`)}
    ${arm(2,`<path d="M0-195V32M0 42V56" stroke="#ffac63" stroke-width="1.9"/><circle cy="37" r="5.5" stroke="#ffc081" stroke-width="2" fill="none"/>`)}
    <circle r="10.5" fill="#382d42"/><circle r="9.3" fill="url(#brass)"/><circle r="5.8" fill="#ede0be"/>
    <circle r="4.6" fill="#562f37"/><circle r="3.5" fill="#ad5b3c"/><circle cx="-1" cy="-1.5" r="1.3" fill="#ffe5b8"/>
  </g>`;
 }
 function make({hour,minute,seconds,speed,phase,trainSpeed,moon,clock=true}:Dial){
  const kind=moon?'moon':hour%24>=15?'dusk':'day';
  const title=clock?`${hour%24} 时 ${minute} 分，${speed} 倍预览`:'青庭町河桥';
  return `<svg class="dial" role="img" aria-label="${title}" viewBox="0 0 800 488" data-quick="${speed>12}" data-speed="${speed}">
   ${wheelWork}
   <g stroke="none" fill="none">
    <image width="800" height="488" href="${scenery(kind)}"/>
    ${localTrain(moon,phase,trainSpeed)}
    ${casework}
    ${clock?chapter+numbers+hands(seconds,speed):''}
   </g>
  </svg>`;
 }
 return make;
})();
