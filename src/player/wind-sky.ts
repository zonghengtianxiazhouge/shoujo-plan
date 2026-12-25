// 窗风 · 天象。The artwork changes with local weather, not the menu selection.
export function weatherArt(night:boolean,rain:boolean,overcast:boolean){
 const cloudy=rain||overcast;
 const [blue,horizon,glow,sun,peak,haze,far,bay,shore,wall,ink,highlight,cloud]=cloudy?
  ['#808aa9','#c9c7da','#ece3e0','#f6f2f2','#8f8da5','#aaadbf','#71728f','#838bac','#565c7a','#d0cddc','#4b4762','#dce0f0','#e1e2ed']:
  night?['#3b365e','#998bac','#f4b889','#fff0c6','#746e8d','#958da2','#535178','#676491','#474666','#8b859b','#393454','#ffdf9a','#d3dcec']:
  ['#8ca4d9','#ffe4cf','#ffdcab','#fff7dd','#baaac7','#d8c7d4','#8789ac','#adc1df','#7179a3','#fcf7dd','#514e70','#fff0bb','#fffef6'];
 const ticks=Array.from({length:72},(_,i)=>`<path d="M260 18v${i%6===0?9:i%3===0?5:2.6}" transform="rotate(${i*5} 260 162)" opacity="${i%6===0?'.94':'.55'}"/>`).join('');
 const train=Array.from({length:3},(_,i)=>`<g transform="translate(${177+i*51} 0)"><rect x="0" y="192" width="50" height="15" rx="2.6" fill="${night?'#d0cac1':'#fff5d7'}"/><path d="M0 202h50v3H0Z" fill="${rain?'#73758f':'#d47d59'}"/><path d="M5 192h39v-2H5ZM6 206h38v2H6Z" fill="${ink}"/>${[3,11,19,27,35,43].map(x=>`<rect x="${x}" y="195" rx=".6" width="5" height="5" fill="${night?'#f9c376':'#635f86'}"/>`).join('')}</g>`).join('');
 const ripples=Array.from({length:23},(_,i)=>`<path opacity="${.24+.55*(i%4)/4}" d="M${144+(i*61)%185} ${226+(i*16)%63}h${8+(i*13)%35}"/>`).join('');
 const rainLines=Array.from({length:89},(_,i)=>`<path d="m${134+(i*73)%258} ${28+(i*41)%248} -4 ${4+(i*11)%16}"/>`).join('');
 const stars=Array.from({length:35},(_,i)=>`<circle cx="${142+(i*71)%239}" cy="${23+(i*79)%112}" r="${.45+i%4*.19}"/>`).join('');
 return `<svg class="horizon" viewBox="0 0 520 324" role="img" aria-label="${rain?'落雨的':overcast?'阴天的':night?'月色里的':'晴空下的'}青庭线和河岸">
 <defs>
  <linearGradient id="ws1" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${blue}"/><stop offset=".62" stop-color="${horizon}"/><stop offset=".87" stop-color="${glow}"/></linearGradient>
  <linearGradient id="wb1" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${bay}"/><stop offset="1" stop-color="${shore}"/></linearGradient>
  <radialGradient id="halo1"><stop stop-color="${sun}" stop-opacity=".99"/><stop offset=".5" stop-color="${sun}" stop-opacity=".31"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient>
  <clipPath id="wrim"><circle cx="260" cy="162" r="125"/></clipPath>
  <path id="wcloud" d="M0 0q11-7 23-5c1-10 13-14 20-10 7-17 31-17 40-3 10-4 23 0 25 8q20-2 26 6l25 4Z"/>
  <path id="wspark" d="M0-9Q.8-1.1 7 0 .8 1.1 0 9-1 1-7 0-1-1 0-9Z"/>
 </defs>
 <g fill="none" stroke="#f7edfc" stroke-width="1">
   <circle cx="260" cy="162" r="131" opacity=".52"/><circle cx="260" cy="162" r="147" opacity=".5" stroke-dasharray="1 5.3"/>
   ${ticks}
   <path d="M155 85Q63 96 44 150c-20 61 96 92 188 95 105 5 252-28 247-76-3-22-47-43-99-49" transform="rotate(-17 260 162)" opacity=".63" stroke-width=".9"/>
 </g>
 <g stroke="none" fill="#ffcf86"><use href="#wspark" transform="translate(91 108)"/><use href="#wspark" transform="translate(415 74) scale(1.12)"/><use href="#wspark" transform="translate(433 93) scale(.56)"/><circle cx="118" cy="68" r="1.9"/><circle cx="107" cy="187" r="1.8"/><circle cx="54" cy="203" r="1.5"/><circle cx="389" cy="259" r="2"/><circle cx="455" cy="124" r="2"/></g>
 <g clip-path="url(#wrim)" stroke="none">
  <rect x="130" y="32" width="260" height="260" fill="url(#ws1)"/>
  ${night&&!cloudy?`<g fill="${sun}">${stars}</g>`:''}
  ${cloudy?'':`<circle cx="275" cy="105" r="76" fill="url(#halo1)"/><circle cx="275" cy="105" r="${night?18:32}" fill="${sun}"/>`}
  <g fill="${cloud}" opacity="${cloudy?'.88':night?'.38':'.87'}"><use href="#wcloud" transform="translate(115 110) scale(.88)"/><use href="#wcloud" transform="translate(300 123) scale(.78)"/><use href="#wcloud" transform="translate(175 140) scale(.47)"/>
  ${cloudy?`<use href="#wcloud" transform="translate(163 85) scale(1.7)"/><use href="#wcloud" transform="translate(93 64) scale(1.5)"/>`:''}</g>
  <g stroke="${cloud}" stroke-width="1.35" opacity=".81"><path d="M158 114h45m-11 4h37m104 9h36m-69-11h24m-86 16h21"/></g>
  <path d="M126 164l30-14 36 5 27-10 21 2 36-18 41 18 22-3 56-17v80H126Z" fill="${haze}"/>
  <path d="M130 158l34-17 49 14 11-3 51 20 60-23 25 3 35-14v65H130Z" fill="${peak}"/>
  <path d="m129 159 23-6 14 4 22-3 63 26 67-18 16 4 22-9 29-3 13 58H135Z" fill="${far}"/>
  <path d="M137 195h24v-8h18v-6h25v9h13v-7h19v14h18v-11h12v-8h18v12h25v-5h20v-9h23v10h25v31H137Z" fill="${wall}"/>
  <path d="M177 182l10-7 14 1 6 6zm73 5 11-8 8 8 7-9h11l5 9zm73-10 10-7h15l9 7z" fill="${ink}"/>
  <path d="M195 186h4v5h-4zm76-4h5v5h-5zm62 0h4v6h-4z" fill="${highlight}"/>
  <path d="M108 206h299v88H108z" fill="url(#wb1)"/>
  <g stroke="${cloud}" stroke-width=".93">${ripples}</g>
  <path d="M132 224l42-4 51 2-52 6 60 1-93 14zm172 1 93-6-9 71h-93l44-24-60-7 56-6-30-10 53-15Z" fill="${shore}" opacity=".59"/>
  <g fill="${ink}"><path d="M123 207h276v5H123zM183 213h8v14h-8zm66 0h7v15h-7zm66 0h7v15h-7z"/><path d="M132 215h251v2H132Z"/></g>
  <g stroke="${ink}" fill="none" stroke-width="1.55"><path d="M130 192Q165 184 186 185t65-4q31-2 68-3 31-1 72-7m-224 35v-40m-6 6h18m-9 4h2m37 30v-34m-5 4h16m88 30v-51m-6 6h17m-11 8h17M124 164q38 15 88 13t97-16q27 8 81 0" /></g>
  ${train}
  <g fill="${ink}"><path d="M123 222l52 25 15 44h-68Zm199 74q-20-22-59-22 45-10 58-24 21-12 45-14l35-15v74Z"/>
  <circle cx="352" cy="238" r="17"/><circle cx="339" cy="245" r="13"/><circle cx="177" cy="244" r="10"/></g>
  ${rain?`<g stroke="#e6f3f8" stroke-width=".92" opacity=".77">${rainLines}</g>`:`<g stroke="${ink}" stroke-width="1.7" fill="none"><path d="M204 80q9-2 12 4 4-7 12-7M227 68q5-2 9 2 2-5 8-5M319 98q5-2 9 2 2-5 8-5"/></g>`}
 </g><circle cx="260" cy="162" r="125" fill="none" stroke="#fff" stroke-width="1"/>
 <circle cx="260" cy="15" r="3" fill="#ffe5a7" stroke="none"/>
 <path d="M103 240Q212 283 337 201M345 197l7-4" opacity=".46" stroke="#fff7ca" fill="none"/>
 </svg>`;
}
