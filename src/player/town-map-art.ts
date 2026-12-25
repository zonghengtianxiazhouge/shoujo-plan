// Original town illustration. Everything here is fixed scenery in the atlas'
// coordinate system. Names, access, the selected route and people belong to the UI.
import { pointOnTownRoad, TOWN_ROADS, TOWN_SITES, townRoad, type TownRoad } from "./town-map-layout.ts";

const ink = "#805b59", roofInk = "#765558", wood = "#987b61";
const glass = "#99a9bf", lightGlass = "#d3dbea", cream = "#f7edcf";
const path = (d: string, fill: string, stroke = "none", width = 1.5) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const line = (d: string, stroke = ink, width = 1.5) => path(d, "none", stroke, width);
const box = (x: number, y: number, w: number, h: number, fill: string, stroke = "none", rx = 0, sw = 1.4) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const oval = (cx: number, cy: number, rx: number, ry: number, fill: string, stroke = "none", sw = 1.4) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const at = (x: number, y: number, content: string, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join("");
const asset = (id: string, x: number, y: number, scale = 1) =>
  `<use href="#tm-art-${id}" transform="translate(${x} ${y}) scale(${scale})"/>`;
const symbol = (id: string, art: string) => `<g id="tm-art-${id}">${art}</g>`;
const foundation = (width: number) => `<g opacity=".46">${oval(5, -2, width / 2 + 9, 5.8, "#aaa186")}</g>`;
const shadow = (width: number) => `<g opacity=".32">${oval(5, 0, width, width * .26, "#b2796e")}</g>`;

function broadleaf(shade: string, foliage: string, sun: string) {
  return shadow(17) + path("M-2 0l1-24 4-4 1 27z", "#a68a68", "#915f57", 1.2)
    + path("M-5-15q-13 1-13-9-8-6-3-15 2-6 8-6 0-9 10-11 7-5 14 2 10-1 12 10 8 4 6 12 3 8-6 14-4 5-11 2-8 6-17 1z", shade, "#a45e59", 1.55)
    + path("M-18-28q-6-4-1-12 4-4 9-4 0-9 9-10 7-4 12 3 8-2 11 6-7-2-9 5-7-5-11 0-7 0-7 7-9-1-13 5z", foliage)
    + path("M-16-38q3-6 8-5m5-5q3-3 7-1m8 13q4-3 8 0", "none", sun, 2.2)
    + line("M1-2l1-21m0 9-7-7m7 1 6-7", "#985754", 1.5);
}

function pine() {
  return shadow(13) + box(-2, -19, 4, 18, "#998265")
    + path("M0-62l-11 23 5-2-12 18 8-2-12 14q17 8 42-1l-11-14 6 1-10-16 4 1z", "#95737b", "#775762")
    + path("M0-61l-10 22 8-3-7 12 9-3-6 12 9-3-6 12-10 3-7-1 10-15-6 3 10-18-4 1z", "#b3898b")
    + line("M2-35l5 4m-7 1-5 4m9 5 6 3", "#deb8b0", 1.7);
}

function cypress() {
  return shadow(11) + box(-1.6, -16, 3.5, 16, "#967e60")
    + path("M1-64c-3 1-9 23-7 29-6 10-8 21-3 26 4 6 14 6 18-1 5-8-1-19-2-28 1-8-3-23-6-26z", "#a97877", "#895962")
    + path("M1-58q-5 17-3 24-6 15-4 21l4 4q-1-12 3-24z", "#c69285");
}

function bench() {
  return shadow(13) + line("M-9-6v7m18-7v7", ink, 1.8)
    + box(-13, -13, 26, 5, "#be9472", ink, 1) + box(-13, -7, 26, 3.5, "#e1b58b", ink, 1);
}

function bicycle() {
  return oval(-6, -4.5, 4.2, 4.2, "none", ink, 1.3) + oval(7, -4.5, 4.2, 4.2, "none", ink, 1.3)
    + line("M-6-4.5l4-7 4 7h-8l8-6 5 6m-9-7-2-2m7 3-1-4h3", "#748b84", 1.4);
}

function pot(x: number, y: number, scale = 1) {
  return asset("pot", x, y, scale);
}

const definitions = `<defs>
  <linearGradient id="tm-art-land" x1="0" y1="0" x2=".35" y2="1" gradientUnits="objectBoundingBox">
    <stop stop-color="#fbe4cf"/><stop offset=".42" stop-color="#ffebd5"/><stop offset="1" stop-color="#ffe6ce"/>
  </linearGradient>
  <linearGradient id="tm-art-water" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#c2d5e7"/><stop offset=".49" stop-color="#95abc5"/><stop offset="1" stop-color="#b0c7de"/>
  </linearGradient>
  <pattern id="tm-art-paper" width="53" height="47" patternUnits="userSpaceOnUse">
    <path d="M3 17l3-1m15 15 2-1m13-21 3 1m7 29 2-1" fill="none" stroke="#8d8c6e" stroke-opacity=".22" stroke-width=".8"/>
    <circle cx="6" cy="34" r=".65" fill="#85836e" opacity=".36"/><circle cx="30" cy="18" r=".55" fill="#fffdf0"/>
  </pattern>
  <pattern id="tm-art-field-lines" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
    <path d="M3 0v11" stroke="#849e78" stroke-width="2" opacity=".57"/><path d="M5 0v11" stroke="#f6edcc" stroke-width="1.4"/>
  </pattern>
  ${symbol("linden", broadleaf("#cd766c", "#f59880", "#ffd4b0"))}
  ${symbol("pear", broadleaf("#df896f", "#fab093", "#ffe0b3"))}
  ${symbol("maple", broadleaf("#b77569", "#d99a83", "#eeb69a"))}
  ${symbol("cherry", broadleaf("#c99691", "#e5b8ae", "#f5d6c4"))}
  ${symbol("pine", pine())} ${symbol("willow",willow())}
  ${symbol("house-timber",contextHouse("timber"))} ${symbol("house-tile",contextHouse("tile"))} ${symbol("house-shop",contextHouse("shop"))}
  ${symbol("cypress", cypress())}
  ${symbol("grass", line("M-6 0l-2-4m4 3 1-6m2 6 3-4m5 5 3-2", "#94a581", 1.45))}
  ${symbol("moss", path("M-8 0q-2-5 3-6 2-4 5-1 4-1 5 6z", "#a4b795") + line("M-6 0h13", "#94a384", 1))}
  ${symbol("flowers", line("M-7 0v-5m6 5 1-8m6 8 1-5", "#95a580", 1.3)
    + oval(-7, -6, 2.7, 2.2, "#d79c83") + oval(0, -8, 2.6, 2, "#f0d298") + oval(7, -6, 2.5, 2, "#d9a88d"))}
  ${symbol("bench", bench())} ${symbol("bike", bicycle())}
  ${symbol("pot", path("M-4-7h8l-1 7h-6z", "#c99575", wood, 1)
    + path("M0-6q-8-4-5-8 4 0 5 5 1-9 4-9 4 4-1 10 5-4 7-2-2 4-10 4z", "#8ca58a", "#829781", .8))}
  ${symbol("lamp", shadow(5) + line("M0 0v-31q0-6 8-6h3", "#727c70", 2.5)
      + path("M7-36h8l-1 3h-8z", "#dfc98d", ink, 1))}
  ${symbol("reeds", line("M-8 0l-4-13m5 12-2-19m5 18 2-24m0 24 5-16m-1 16 6-8", "#829e82", 1.8)
    + line("M-3-24l1-3m-7 8-1-4m12 7 2-4", "#a29368", 2.3))}
  ${symbol("rock", path("M-10-1l5-6 7-2 7 6-3 3H-7z", "#b6b9a0", "#8e9e8f", 1.2)
    + line("M-5-6h5l3 3", "#dcdcc1", 1.3))}
</defs>`;

// Irregular meadow edges, terraces and levees describe the country around the
// built-up blocks. Paving is drawn separately, only for actual walking edges.
function terrain() {
  const mountains =
    path("M0 0h1600v65q-114 14-193-1-88-16-168-6-105 17-219-9-129-27-226-13-112 13-195 22-99 12-188-9-81-20-164 2Q113 83 0 60z", "#ffead4")
    + path("M0 33Q74 2 121 22q28-1 51 10 54-34 88-27 27 2 55 19 39-20 91-1 34 13 59 5 53-32 100-18 53 13 86 3 61-31 115-5 47 23 83 15 71-19 122 9 58 16 119-7 59-24 103-6 52 21 92 15 64-22 107-8 59 23 97 9 49-18 111-3v41H0z", "#f9c1ae")
    + path("M0 57q59-28 107-13 50 19 91 2 46-22 82-14 51 15 95 12 44-1 75 8 60 11 95-7 44-26 92-16 39 10 76 9 42-3 66 10 50 20 91 8 52-20 107-1 54 19 98 7 41-13 77-4 66 19 116 2 85-32 146-5 49 18 94 1 42-17 92 0v25q-133-4-212 2-100 7-218-5-222-28-392 3-87 17-191 8-163-17-296 4-126 20-219 4Q84 80 0 100z", "#eba395")
    + line("M-6 77q74-18 142 1t116-7m205 1q91 14 159-9m90-5 45 8m555 8q61-12 95-3m98 6q58-14 101-10", "#9caf98", 1.4)
    + path("M0 96q119-22 202-1 84 18 127 9 111-17 187-12 96 8 163-3 87-18 176-17 102-2 195 11 80 12 148 9 98-7 176-5 129 12 226 4v19q-170-2-276-1-178-8-275-14-122-9-239 5-170 19-289 2-81-10-174 7-99 19-180 4Q80 95 0 116z", "#fac5ac");
  const hills = [
    ["M-30 118Q121 83 224 107T457 126q103-5 185 27 83 33 153 21l45 109q-138-17-217 24-163 67-302 6-122-49-291 32z","#fbdcc3"],
    ["M-22 256q102-9 195 43 110 59 196 45 92-18 179 6 97 21 160 0 61-14 117 11l-31 66q-132 35-249 7-123-29-260 7-112 19-307-19z","#f7d9be"],
    ["M-22 436q80 13 145-4 190-57 307-30 102 19 183 13 83-6 157-29 84-26 190-7l-61 140q-80 65-174 89-157 37-278 11-68-16-175-1-170 35-294 8z","#ffedd7"],
    ["M-21 633q112-36 215-18 163 35 253 22 123-20 232-11 100 11 178 76 59 56 137 50l-51 197H-21z","#f9dec6"],
    ["M765 335q90 15 180 8 115-14 185 32 89 58 172 39 101-30 185-33l-40 123-131 87q-75 1-151 36-112 46-225 23-104-24-151-89-34-51-126-49z","#f5d6c0"],
    ["M875 653q94-51 181-45 110 8 198-50 85-55 160-50l-26 244-160 196H811q-10-72 36-135 56-73 28-160z","#f2d0bc"],
  ].map(([d,c]) => path(d!, c!)).join("");
  const riverBank = "M1650 346C1566 373 1573 455 1491 492S1369 540 1348 591C1321 652 1372 706 1323 774S1205 850 1141 919";
  const river = riverBank + "L1301 940C1371 871 1452 837 1477 769S1473 654 1510 612C1558 567 1629 557 1665 484Z";
  const water = path(riverBank + "L1680 948H1112C1181 855 1270 838 1310 765S1308 647 1336 588C1366 531 1426 515 1483 482S1553 374 1650 332Z","#c1c6a2")
    + path(river, "url(#tm-art-water)", "#8baa9b", 2.3)
    + line("M1602 412q-26 63-91 90t-101 45m-45 54q-15 42-4 75m-39 119q-27 37-66 58", "#d5e7d2", 4)
    + line("M1560 490q-29 28-66 35t-72 34m-48 26q-16 36-12 72m-3 54q0 41-37 77m-4 11q-31 29-68 48m315-367q9-15 13-28", "#77aaa5", 2)
    + line("M1502 550q-61 13-84 41m-20 34q-11 34-5 59m-13 61q-6 23-27 49m-27 29q-35 34-68 50m259-339 22-13", "#badbd0", 2.3)
    + line("M1547 523q-14 12-36 19m-79 58-6 8m25 44-3 26m-49 105-16 21m-82 45-23 17m103-260-5 14", "#e8efda", 2.1);
  const fields = [
    "M-13 365q47-20 110-11l50 30-86 48-74-7z", "M-14 445l74 6 97-49 32 18q-40 55-100 77l-103 10z",
    "M14 692l94-33 68 17-100 49-64-13z", "M10 728l71 12 104-52 31 14q-69 43-151 74l-55-14z",
    "M1495 669q34-63 93-69l67-8-5 46q-77 0-139 59z", "M1491 710q75-68 157-61l-1 51q-71 3-148 50z",
    "M1487 765q81-51 157-52v42q-94 16-167 49z", "M1456 831q102-49 185-58v49q-107 26-203 57z",
  ].map((d,i) => path(d, i % 2 ? "#c4ce9c" : "#b8c89d", "#a7b68e", 1.5) + path(d,"url(#tm-art-field-lines)")).join("");
  return box(0,0,1600,900,"url(#tm-art-land)") + mountains + hills
    + path("M725 156q36-54 107-66 119-21 210-12 117 9 184 9 78-4 151 14 80 18 144 10l38 225q-34 50-98 55-113 15-202 3-122-14-234-7-78 14-125-4-89-34-99-87z", "#e4dec3")
    + path("M753 169q50-44 129-52 109-12 193-6 97 9 174 5 89-4 153 15l79 32 26 144-61 68q-108 7-205 0-92-9-179 1-73 10-122-3-107-32-155-98z", "#ebe4cb")
    + path("M60 823q103-68 194-46 86 20 159 7 88-17 156 5 89 35 157 18 54-16 126 10l-24 86H0z", "#d2d5b1")
    + path("M938 726q45-93 140-97 78-1 141-27l67 50 6 102-50 85q-153 17-260-49z","#bbcca6")
    + fields + water
    + line("M5 536q61-5 110-26m-109 32q54 0 86-15m-69 241 29 8m103 61q88-44 171-23m-165 29q61-28 94-28m1245-228q25-26 75-37m-136 317q49-22 112-35", "#aab491", 1.8)
    + box(0,0,1600,900,"url(#tm-art-paper)");
}

function block(x: number, floor: number, width: number, height: number, depth: number,
  face: string, side: string, top: string) {
  const eave = floor - height, right = x + width, lift = depth * .54;
  return path(`M${right} ${floor}l${depth} ${-lift}v${-height}l${-depth} ${lift}z`, side, ink, 1.8)
    + box(x,eave,width,height,face,ink,0,1.8)
    + path(`M${x} ${eave}l${depth} ${-lift}h${width}l${-depth} ${lift}z`,top,ink,1.8);
}

function windowPane(x: number, y: number, width: number, height: number, frame = "#708a80") {
  return box(x,y,width,height,glass,frame,.4,1.3)
    + path(`M${x+1} ${y+height-1}l${width*.6} ${2-height}h${width*.24}l${-width*.58} ${height-2}z`,lightGlass)
    + line(`M${x+width*.5} ${y+.5}v${height-1}`,frame,1)
    + line(`M${x-1} ${y+height+.7}h${width+2}`,frame,1.3);
}

function tileRoof(x: number, y: number, w: number, depth: number, rise: number, color: string, side: string) {
  const dx = Math.round(depth*.67), ridge = y-rise, ridgeWidth = w-8;
  const roof = path(`M${x-3} ${y}l${dx+6} -${rise}h${ridgeWidth}l${5-dx} ${rise}z`,color,roofInk,1.8)
    + path(`M${x+w} ${y}l${depth+3} ${-depth*.54}l${dx-depth-4} ${-rise+depth*.54}z`,side,roofInk,1.8);
  const seams = repeat(Math.floor(w/9)-1,i => line(`M${x+8+i*9} ${y-2}l${dx+3} ${4-rise}`,side,1))
    + line(`M${x+.5} ${y-3.5}h${w-2}m${dx-w+8} ${ridge-y+5.5}h${ridgeWidth-3}`,"#ffedcf",.9);
  return roof + seams + line(`M${x-4} ${y+.6}h${w+5}l${depth+3} ${-depth*.54}`,roofInk,2);
}

function rail(x: number, y: number, w: number, height: number, color = "#788b7b", posts = 7) {
  return line(`M${x} ${y-height}h${w}m${-w} ${height*.58}h${w}`,color,1.6)
    + repeat(posts,i => line(`M${x+w*i/(posts-1)} ${y+1}v-${height+2}`,color,1.45));
}

function apartment() {
  return foundation(104)
    + block(-48,-7,92,72,21,"#e7c7aa","#d6b49c","#e7cbb2")
    + block(-51,-76,99,4,23,"#ae8876","#927b70","#c88f7c")
    + block(4,-84,16,9,9,"#ded6ba","#bdbaa8","#dedfc8")
    + line("M7-94v-12m-6 3h12m-10-3h8",ink,1.2)
    + repeat(3,floor => {
      const y = -68 + floor*22;
      return windowPane(-39,y,20,16) + windowPane(-13,y,17,16) + windowPane(11,y,13,16)
        + box(31,y+1,8,16,"#b7b9a1",ink,.5,1.2) + box(-47,y+13.5,76,3.2,"#dddac2",ink,.5,1.1)
        + rail(-45,y+14,71,7.6,"#829282",11);
    })
    + path("M44-10l12-6v-18l-9 1v-4l13-4v25L47-7z","#d0c2a5",ink,1.1)
    + line("M46-38l14-7m-13-13 12-7m-13 8v10m3-4 8-5",ink,1.3)
    + box(-8,-23,15,17,"#a8af96",ink) + line("M-.5-22v15",ink,1)
    + box(-12,-8,23,3,cream,ink,.8,1) + pot(-41,-3,.84) + asset("bike",53,-1,.8);
}

function homes(kind: "chinatsu" | "rina" | "shiori") {
  const colors = {
    chinatsu: ["#eacfaf","#c5af8e","#c88a72","#a96f62"],
    rina: ["#e7dab9","#c3b69b","#8b959e","#727e8a"],
    shiori: ["#ead4ac","#c2ad88","#7e9d8c","#6f8b7a"],
  }[kind];
  const [face, side, tiles, dark] = colors as [string,string,string,string];
  const w = kind === "shiori" ? 60 : 66;
  let house = foundation(w+16) + block(-w/2,-6,w,39,16,face,side,cream);
  if (kind === "chinatsu") {
    house += block(-24,-37,42,21,12,face,side,cream)
      + tileRoof(-27,-58,48,15,15,tiles,dark) + windowPane(-16,-52,17,12)
      + tileRoof(-w/2-3,-35,w+3,18,12,tiles,dark)
      + windowPane(-24,-26,15,15) + box(0,-25,12,19,"#b39b78",ink)
      + path("M16-22h14v12H16z",lightGlass,ink,1.2)
      + line("M-44-28l-18-5m3 0v18",wood,1.4) + path("M-55-31l5 1-1 6-5-1z","#f1e9ce",ink,.8);
  } else if (kind === "rina") {
    house += block(10,-40,18,10,12,face,side,cream) + box(18,-62,5,15,"#b7ad95",ink,.2,1.1)
      + tileRoof(-38,-45,76,21,20,tiles,dark)
      + path("M-34-29h69v3h-69z","#c4b59a")
      + windowPane(-25,-30,19,17) + box(1,-31,15,25,"#c0af8c",ink)
      + line("M5-29v20m4-20v20m4-20v20",wood,1.1) + windowPane(21,-25,9,12)
      + path("M-5-28l7-6h17l4 6z",tiles,ink,1.2)
      + asset("moss",-40,-5,1.9);
  } else {
    house += tileRoof(-35,-43,69,18,18,tiles,dark)
      + path("M-16-42l14-16 16 16z","#e6d2ae",ink,1.5) + path("M-19-42l17-19 18 19", "none",dark,3)
      + windowPane(-6,-49,8,6) + windowPane(-24,-34,20,16)
      + box(2,-31,14,25,"#ac9473",ink,.5) + windowPane(5,-28,8,10)
      + path("M-25-16v4h20v-4z","#bf8c76",wood,1) + asset("flowers",-15,-16,.8)
      + pot(26,-5,.9) + rail(-49,-4,15,9,wood,4);
  }
  return house + box(-2,-7,18,2.8,"#e4d9b9",ink,1,.8) + pot(-w/2-3,-3,.84);
}

function schoolhouse() {
  const facade = foundation(158) + block(-61,-7,138,75,24,"#e5ceaa","#c6b99b","#e4dec3")
    + line("M-61-56H77m-138 24H77","#b4ab8b",2.4)
    + repeat(3,f => repeat(7,i => {
      if (f === 2 && i === 3) return "";
      return windowPane(-55+i*18,-74+f*23,13,13.5);
    }))
    + repeat(3,f => line(`M83 ${-71+f*23}l13-7v12l-13 7z`,"#84998a",1.5))
    + box(-1,-29,14,22,"#b4c2a8",ink) + line("M6-27v20",ink,1)
    + path("M-9-29l7-6h18l8 5-1 3H-9z","#a8b8a0",ink,1.5)
    + box(-7,-8,27,3.5,"#ebe2c7",ink,.5,1)
    + path("M-64-79H80l24-14v-4L80-84H-64z","#9caa91",ink,1.5);
  const roof = path("M-64-84l24-14h144L80-84z","#e5ae95",ink,1.7)
    + path("M-49-87l12-7h111l-10 7z","#d0d3b7")
    + block(27,-91,23,12,10,"#daccac","#b5af95","#b9c3a9")
    + box(31,-99,6,8,"#9fab95",ink,.3,1)
    + rail(-38,-97,140,7,"#80927e",15)
    + line("M-62-86v-6l23-13m119 20v-7l24-13m-13 7v7","#80927e",1.3)
    + oval(58,-66,7.4,7.4,"#fbefd2","#778675",1.7) + line("M58-71v5l3 2",ink,1.3);
  return facade + `<g data-map-building="rooftop">${roof}</g>`;
}

function canteen() {
  return foundation(120) + block(-53,-7,106,37,16,"#e8cba8","#ccb89a",cream)
    + block(-32,-44,60,9,12,"#ead4b0","#c3b196",cream)
    + tileRoof(-57,-43,112,20,15,"#c79378","#ad806b")
    + box(23,-68,8,19,"#c8b79b",ink,.5) + box(21,-69,12,3,"#9da492",ink,1,1)
    + repeat(3,i => windowPane(-44+i*17,-32,13,15))
    + box(10,-32,15,25,"#9bae99",ink) + windowPane(13,-29,9,14)
    + path("M1-32l8-7h21l6 7z","#b78b73",ink,1.25)
    + windowPane(34,-29,12,13) + pot(-49,-3,.8)
    + at(61,-4,asset("bench",0,0,.58));
}

function libraryBuilding() {
  return foundation(111) + block(-50,-6,99,49,18,"#ddc8a9","#c1af90",cream)
    + block(-54,-52,106,4,20,"#9ca893","#899a86","#b2bca1")
    + block(-18,-58,37,10,10,"#e0d1ae","#beb99d","#a0af96")
    + repeat(2,row => repeat(4,i => windowPane(-42+24*i,-45+row*19,15,12)))
    + box(-5,-25,14,19,"#b7ab8e",ink) + line("M2-23v17",ink,1.4)
    + path("M-13-28l10-8h16l8 7v3h-34z","#a6b19a",ink,1.4)
    + path("M-4-63q4-3 9 1 5-4 10-1v5q-5-2-10 1-5-3-9-1z","#f6e9c9",ink,1)
    + pot(-53,-3,.9) + pot(51,-3,.9);
}

function playingField() {
  const track = box(-72,-73,151,61,"#cf9f7e","#9b927b",25,1.6)
    + box(-68,-70,143,55,"none","#f1d9b3",23,1.3)
    + box(-64,-67,135,49,"none","#f1d9b3",21,1.2)
    + box(-59,-64,125,43,"#a7b88b","#eed9ae",19,1.25)
    + box(-40,-58,84,30,"none","#e8e6c1",.3,1.3)
    + line("M2-58v30m-42-23h10v15h-10m84 0H34v-15h10","#e8e6c1",1.25)
    + oval(2,-43,7.8,7.8,"none","#e8e6c1",1.15)
    + path("M-43-49h4v12h-4zm86 0h4v12h-4z","none","#f1edd2",1.65);
  return path("M-13 1l3-11 18-4 10 5-2 6z","#d7c8a5")
    + `<g transform="translate(-7 0) skewX(-23) scale(1.24 1.15)">${track}</g>`
    + path("M57-70l11-7h32l-10 7z","#c4c5ac",ink,1.1)
    + path("M58-70v4h32l10-7v-4l-10 7z","#b3b99e",ink,1.1)
    + line("M65-71h27m-22-3h25","#e1debd",1.3)
    + line("M-47-16v-25m7 24v-24","#9ba893",1.5)
    + path("M-47-41l8 2-3 3-5-1z","#cd907b",wood,.7)
    + path("M-40-42l8 2-3 3-5-1z","#9db6a3",ink,.7);
}

function schoolGate() {
  return line("M-54-9l25 2m58 0 22-7","#a3ad91",2.2)
    + repeat(3,i => line(`M${-48+i*7} -8v-7m${86-i*13} 5v-8`,"#91a18b",1.3))
    + path("M-34-4v-23l6-3 9 2v22l-5 3z","#d7c6a9",ink,1.6)
    + path("M21-3v-24l5-3 9 2v21l-5 4z","#d7c6a9",ink,1.6)
    + path("M-35-27l6-4 11 2v3l-7 3zM20-27l6-4 10 2v3l-6 3z","#b9baa3",ink,1.3)
    + box(-30,-19,5,8,"#839894",ink,.4,.8)
    + line("M-19-8v-10m1 5 10 4m-3-1v-4m32-6-8 5v8",ink,1.4);
}

function awning(x: number, y: number, width: number, color: string, pale: string, strips = 9) {
  const w = width/strips;
  return repeat(strips,i => path(`M${x+i*w} ${y}h${w}l-3 7h${-w}z`,i%2 ? pale : color,wood,.55)
    + path(`M${x-3+i*w} ${y+7}h${w}v3q${-w/2} 3 ${-w} 0z`,i%2 ? pale : color,wood,.6))
    + line(`M${x-3} ${y+7}h${width}`,wood,.95);
}

function convenience() {
  return foundation(93) + block(-37,-7,86,42,16,"#eee1c3","#c6c5a9","#dfdfc2")
    + block(-40,-46,92,5,17,"#c2cbb0","#a0b196","#d7dcc0")
    + block(17,-53,16,5,8,"#b0baa5","#9ea993","#d3d5b8")
    + box(-39,-46,89,5.5,"#779d8c","#729182",0,1)
    + box(-39,-39.5,89,2.4,"#c7886f")
    + windowPane(-31,-32,25,23) + windowPane(-1,-32,18,25)
    + windowPane(20,-32,23,23)
    + box(-28,-18,16,5,"#c6b485") + box(24,-19,13,5,"#c7ad88")
    + path("M-31-29h23v3h-23zm54 0h20v3H23z","#e1d5a8")
    + box(56,-31,12,25,"#c78d76",ink,1.4) + box(58,-28,8,9,"#d2d8bc",ink,.7,.8)
    + line("M60-24h4m-4 3h4m-2 6h3",ink,.9)
    + line("M-44-5v-47",ink,2.1) + box(-53,-58,18,13,cream,ink,2)
    + box(-51,-54,14,3,"#779d8c") + box(-51,-49.5,14,1.7,"#c7886f");
}

function supermarket() {
  return foundation(138) + block(-69,-7,128,46,18,"#e9dcbb","#c8c4a5","#d9d8bc")
    + block(-73,-50,136,5,20,"#aab498","#96a98f","#c2c8a7")
    + block(-35,-58,20,7,10,"#b9bba1","#a1ab95","#d4d6ba")
    + block(28,-57,15,5,8,"#b9bba1","#a1ab95","#d4d6ba")
    + box(-70,-50,131,12,"#93ad8b",ink,1.4)
    + path("M-12-47q4-4 7 0 4-4 7-1-1 7-7 7-5 0-7-6z","#f1dfaa",wood,.8)
    + line("M-5-47q1-5 5-4","#819881",1.2)
    + repeat(4,i => windowPane(-61+i*16,-31,14,23))
    + windowPane(6,-31,18,25) + windowPane(29,-31,22,22)
    + awning(-65,-35,65,"#9bb68c","#f0dfb4",8)
    + repeat(3,i => at(-60+i*13,-4,box(0,-8,12,7,"#c59f71",wood,.4,1)
      + oval(3,-9,2.4,2.2,i===1?"#d3ad68":"#bd8c68")
      + oval(7,-10,2.6,2.4,i===2?"#a5b178":"#caa36c") + oval(10,-9,1.9,2.1,"#a3a77b")))
    + asset("bike",63,-2,.78);
}

function bookstore() {
  const shelves = repeat(7,i => box(-36+i*3,-15-(i%3)*1.5,1.8,6+(i%3)*1.5,
    ["#b98972","#c9b27b","#b98787"][i%3]!));
  return foundation(92) + block(-43,-6,83,51,16,"#ddbd9d","#c2aa8c","#d6c5a3")
    + tileRoof(-46,-56,90,18,13,"#899995","#738786")
    + repeat(3,i => windowPane(-33+i*25,-49,15,11))
    + box(-45,-36,86,8,"#839991",ink,1)
    + path("M-9-34q5-3 10 0 5-3 10-1v4q-6-1-10 1-6-3-10-1z",cream,ink,.8)
    + windowPane(-38,-26,28,19) + shelves + box(-3,-27,14,21,"#ae9271",ink)
    + windowPane(0,-24,9,11) + windowPane(16,-26,18,17)
    + line("M18-13h14m-14-3h14","#bcac89",1)
    + path("M43-7l4-14h12l-3 14z","#ba996f",wood,1.2)
    + path("M46-9l3-10h8l-2 10z","#7e9286") + line("M51-16h4m-5 3h4",cream,.9)
    + pot(-43,-2,.87);
}

function cafe() {
  return foundation(82) + block(-44,-6,80,43,16,"#e8ccaa","#c8b08d",cream)
    + tileRoof(-47,-48,86,20,17,"#ba8a73","#a47665")
    + box(-40,-42,74,6,"#9e8570",wood,.6,1)
    + windowPane(-37,-28,24,19) + box(-7,-29,13,23,"#ac8e6d",ink)
    + windowPane(-4,-26,7,11) + windowPane(13,-27,17,16)
    + awning(-38,-34,70,"#c99277","#f0dcc1",10)
    + line("M-45-38h-11v5",wood,1.8) + oval(-56,-27,8,8,cream,wood,1.2)
    + path("M-60-29h6v3q-1 3-5 2z", "#a98469")
    + line("M-54-29q5-1 3 2l-2 1m-7 3h8",wood,.8)
    + at(54,-6,line("M0 0v-20",wood,1.4) + path("M-13-20q12-17 25 0z","#9eb19a",ink,1)
      + path("M-4-20q3-10 4-11 4 4 5 11z","#c2c7a6")
      + oval(0,-7,7,2.4,"#d3b68b",wood,1) + line("M-2-5l-1 5m4-5 2 5m-14-5v4m20-4v4",wood,1.1))
    + pot(-43,-3,.95);
}

function cinema() {
  const bulbs = repeat(14,i => oval(-53+i*6.8,-29.3,1.35,1.1,"#f5d795"));
  return foundation(110) + block(-66,-7,105,49,18,"#b9beaa","#9aab98","#d3cdb1")
    + block(-68,-55,109,4,19,"#8c9c91","#788e83","#afbaa4")
    + block(-55,-54,25,20,13,"#91a59a","#7b9187","#a7b09c")
    + path("M-55-75v-6l7-3h13v9z","#bf907b",ink,1.3)
    + oval(-42,-64,9.2,9.2,"#e2bf8e",ink,1.4)
    + repeat(4,i => oval(-42+Math.cos(i*Math.PI/2)*4.2,-64+Math.sin(i*Math.PI/2)*4.2,1.9,1.9,"#8d977f"))
    + box(-61,-51,94,11,"#b98271",ink,.7,1)
    + repeat(3,i => path(`M${-20+i*13} -47l3-2 3 2-3 3z`,"#f0d29b"))
    + box(-60,-31,18,22,"#d3b18c",ink,1) + box(-58,-29,14,16,"#94afa1",ink,.5,.8)
    + path("M-58-14l6-10 3 5 3-2 2 7z","#e3b18e")
    + box(11,-31,18,22,"#d0b08d",ink,1) + box(13,-29,14,16,"#c4917f",ink,.5,.8)
    + oval(20,-23,3.6,3.6,"#efd2ac") + line("M16-16h8",cream,.8)
    + windowPane(-32,-30,16,23) + windowPane(-13,-30,16,23)
    + path("M-65-34l11-7h93l-7 7z","#aab59e",ink,1.4)
    + path("M-65-34H33v8h-98z","#c79075",ink,1.4)
    + path("M33-34l7-7v8l-7 7z","#ac826d",ink,1.25)
    + bulbs + box(-34,-8,42,3,"#dfd4b4",ink,.5,.9);
}

function park() {
  const swing = line("M-80-10l8-33 8 32m-9-32h24l9 30m-9-30-7 32",wood,2.2)
    + line("M-68-41l-2 21m10-21-2 21",ink,1)
    + path("M-71-21h10l2 2h-11z","#c58a71",wood,1);
  return swing + foundation(67)
    + path("M-33-9l10-6h52l-9 7z","#d4c39c",wood,1.4)
    + line("M-26-11v-26m44 26v-26m-29 22v-28m42 27v-27",wood,3.2)
    + path("M-34-36l20-16 15-4 34 15-8 5z","#91a798",ink,1.6)
    + path("M-34-36l17-14 18-6 16 20z","#abc0a4",ink,1.25)
    + path("M-34-36h58l11-6v3l-11 6h-58z","#879b89",ink,1.25)
    + asset("bench",-4,-10,.82) + pot(27,-5,.7)
    + asset("flowers",-41,-4,1.1) + asset("flowers",36,-3,.9);
}

function riverLanding() {
  return path("M-8 1l12-13 38 4 23 12-17 13-38-7z","#caaf89","#938d75",1.5)
    + repeat(7,i => line(`M${3+i*7} ${-10+i*.9}l-6 9`,"#ae9878",1.05))
    + path("M8 7l40 10 18-13v5L48 22 8 12z","#ab9c80","#8d8d78",1.3)
    + line("M46 15V3l18-12m-8 14v-9m8 12V-8",ink,1.9)
    + asset("bench",25,-9,.78) + asset("reeds",61,26,1.05) + asset("rock",64,32,.78)
    + asset("reeds",42,29,.75);
}

function wheatHouse() {
  return foundation(93)
    + block(-44,-7,79,36,15,"#e8cc9e","#be9c78","#648581")
    + box(-45,-45,81,11,"#537e77",wood,1.3)
    + path("M-16-37q3-7 12-5l7 2q6 4-2 4h-16z","#f4ca7c",wood,.88)
    + line("M-10-41l2 3m2-3 2 3m2-2 2 2",wood,.86)
    + windowPane(-38,-28,34,20,"#496f6a") + windowPane(2,-28,26,16,"#496f6a")
    + line("M-38-17h34m5 5h28",wood,1.7)
    + repeat(5,i=>oval(-34+6.4*i,-20,2.7,2.3,"#e4ae64",wood,.61))
    + awning(-44,-32,77,"#c8794c","#f3d7a8",13)
    + asset("bench",-17,-5,.56) + pot(34,-4,.83) + asset("bike",-46,-3,.64);
}

function streetCorners() {
  return asset("flowers",-38,-10,.85)
    + line("M-20-8l2-28","#b78164",2.7)
    + oval(-17,-39,5.6,6.6,"#d9a280","#aa8068",1.4)
    + oval(-17,-39,4,4.8,"#b5c7ae","#829780",1)
    + line("M-19-40l3-2","#e1e6c8",1.1)
    + path("M13-7q6-4 11-4l16 1-4 3z","#c4bba0",wood,.8)
    + asset("flowers",23,-12,.85);
}

function shoppingGate() {
  return line("M-23-4v-45m40 45v-45","#7f9586",3.8)
    + box(-26,-6,6,4,"#b6ae91",ink,.5,1) + box(14,-6,6,4,"#b6ae91",ink,.5,1)
    + path("M-26-46q22-18 46 0l-1 7q-23-13-44 0z","#c48772",ink,1.5)
    + line("M-21-45q20-12 36 0","#edd1a6",1.4)
    + path("M-22-35l5 8 5-8zm13-2 5 8 5-8zm14 0 5 7 4-7z","#d6b480",wood,.85)
    + line("M-22-35q18 2 36-2",wood,.95) + asset("lamp",33,-4,.7) + pot(-31,-4,.92);
}

function leisureEntrance() {
  return asset("flowers",-31,-3,1.12) + line("M-16-4v-26m14 24v-24",wood,2.7)
    + box(-21,-28,25,17,"#d9ceac",wood,1.6) + box(-18,-26,19,11,"#aab99c","#8e9a82",.4,.8)
    + line("M-17-17l6-5 5 2 5-3","#e5deb8",1.2)
    + path("M-24-28l5-5h22l4 5z","#88a08e",ink,1.2)
    + asset("bench",22,-6,.76) + asset("grass",35,0,.9);
}

function building(id: string, art: string) {
  const p = TOWN_SITES[id]!.point;
  const entrance = ["street","school","commerce","leisure"].includes(id)
    ? '<rect x="-27" y="-26" width="54" height="32" fill="none" pointer-events="all"/>' : "";
  return `<g data-map-building="${id}" transform="translate(${p.x} ${p.y})">${entrance}${art}</g>`;
}

function paintBuildings() {
  const classroom = townRoad("classroom","rooftop")!;
  // The outside stair returns from the front door and reaches the west end of
  // the actual roof. Its upper landing is above the building's painted wall.
  const stairs = line(classroom.path,"#a5997c",7) + line(classroom.path,"#ded0ab",4.8)
    + line("M1004 176l5 2m-3-9 5 3m-1-9 5 4m1-10 5 4m1-10 5 4m1-9 5 4m1-8 4 3","#9b967c",1.2);
  return [
    building("chinatsu-home",homes("chinatsu")), building("rina-home",homes("rina")),
    building("classroom",schoolhouse()), `<g pointer-events="none">${stairs}</g>`, building("canteen",canteen()),
    building("library",libraryBuilding()), building("room",apartment()),
    building("shiori-home",homes("shiori")), building("field",playingField()),
    building("bakery",wheatHouse()), building("street",streetCorners()), building("school",schoolGate()),
    building("convenience",convenience()), building("supermarket",supermarket()),
    building("river",riverLanding()), building("commerce",shoppingGate()),
    building("leisure",leisureEntrance()), building("cafe",cafe()), building("bookstore",bookstore()),
    building("park",park()), building("cinema",cinema()),
  ].join("");
}

function roadWidth(road: TownRoad) {
  if (road.from === "classroom") return 7;
  if (road.from === "school" && ["classroom","canteen","library","field"].includes(road.to)) return 12;
  if (road.from === "room" || road.from.endsWith("-home")) return 14;
  if (road.from === "park" || road.to === "park" || road.to === "river") return 15;
  return 20;
}

function paintRoads() {
  const strokes = (extra: number, color: string) => TOWN_ROADS.map(r => line(r.path,color,roadWidth(r)+extra)).join("");
  const stripes = (x: number, y: number, angle: number) =>
    `<g transform="translate(${x} ${y}) rotate(${angle})">${repeat(5,i=>box(-8,-8+i*3.4,16,1.65,"#fff7df"))}</g>`;
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">
    ${strokes(5.5,"#b5ae8e")}${strokes(2.6,"#d3c8a7")}${strokes(0,"#f7ead0")}
    ${stripes(377,369,54)}${stripes(965,402,53)}${stripes(602,548,-49)}
  </g>`;
}


function contextHouse(style: "timber" | "tile" | "shop") {
  const timber = style === "timber", shop = style === "shop";
  const face = timber ? "#d8bf9f" : shop ? "#dcc7a9" : "#d8ceb1";
  const tiles = timber ? "#b0957d" : shop ? "#ae9382" : "#b48078";
  const shade = timber ? "#96836f" : shop ? "#9e8878" : "#84958a";
  return foundation(46) + block(-23,-3,44,shop?26:24,12,face,"#c4b79b","#dcd8b9")
    + tileRoof(-26,shop?-28:-26,50,14,shop?9:13,tiles,shade)
    + (timber ? line("M-20-23v19m12-19v19m12-19v19m13-19v19", "#ad9377",1.6) : "")
    + windowPane(-16,-20,12,10,"#87978a") + box(2,-20,10,16,"#b4a38a","#8e8c79",.6,1.1)
    + (shop ? box(-23,-25,44,6,"#a8b098","#92a086",.5,1) : pot(-23,-3,.6));
}

function wall(x: number, y: number, toX: number, toY: number, height: number) {
  const dx = toX-x, dy = toY-y, joints = Math.floor(Math.hypot(dx,dy)/14);
  return path(`M${x} ${y}l${dx} ${dy}v-${height}l${-dx} ${-dy}z`,"#c8c8a9","#a0a88c",1.25)
    + line(`M${x} ${y-height-1}l${dx} ${dy}`,"#e1dcc0",2.1)
    + repeat(joints,i => {
      const t=(i+.55)/joints;
      return line(`M${x+dx*t} ${y+dy*t-height+1.5}v${height*.44}m3 .2v${height*.34}`,"#acb094",.95);
    });
}

function flowerbed(x: number, y: number, width: number, color = "#c7a188") {
  const flowers = repeat(Math.floor(width/8),i => {
    const h=3+(i*7%6), dx=5+i*8;
    return line(`M${dx} -3l.6-${h}`,"#829a80",1.1)
      + oval(dx+.6,-h-3,2.2,1.7,i%3?color:"#e0c891");
  });
  return at(x,y,path(`M0-3l5-5h${width}l-5 5z`,"#a4b38b","#9ba487",1)
    + path(`M0-3h${width}v3H0z`,"#c3b997","#a9a487",.9) + flowers);
}

function bikeShelter() {
  return path("M-27 0l7-5h41l-7 5z","#cacbb0")
    + line("M-24-1v-18m37 18v-18m9 13v-18",ink,1.6)
    + asset("bike",-13,-2,.68) + asset("bike",0,-2,.69) + asset("bike",12,-3,.65)
    + path("M-29-19l8-9h46l-9 9z","#aabcb0","#8f9c8b",1.3)
    + line("M-21-25h42m-45 3h43","#d5d7b9",1);
}

function wash(d: string, color: string) { return path(d,color); }

function gardens() {
  const residentialLawns =
    wash("M74 168q24-37 83-43 63-5 108 13l-18 43-8 27q-52 29-101 9-30-8-64-49z","#c5d2a8")
    + wash("M275 104q62-42 141-16l12 29-14 29q-51 9-107 1z","#c5cfa9")
    + wash("M423 162q46-52 110-43l67 11 2 38q-60 27-127 14z","#cbd5ab")
    + wash("M542 225q43-34 104-29l39 21-14 28q-49 33-104 30z","#c6d2a9")
    + wash("M81 306q51-27 106-12l60 26 26 34q-65 22-118 3-43-17-74-15z","#c6d1ab");
  const centralLots =
    wash("M493 402q39-32 101-29 56 2 104-2l50 21 27 37q-37 34-110 46-60 12-113 3z","#d1c8a8")
    + wash("M495 402q44-25 107-23 70-2 103-5l39 20 24 32q-27 28-104 42-56 10-109 2z","#e5d4af")
    + wash("M302 558q45-46 111-45 52 1 89 20l50 32-33 49q-76 12-143-8z","#dbceac")
    + wash("M92 718q64-35 130-35 52-1 106 34l40 39-31 41q-68 4-130-17l-119-31z","#ded1ad")
    + wash("M535 752q16-21 55-35 35-13 56-8l7 73-52 19-73-12z","#cfcea8");
  const schoolYard =
    wash("M749 184q13-42 34-55l65-22q63-14 102-7l-35 45-62 14-75 47z","#c5cba7")
    + wash("M943 229q20-13 42-6l25 14q13 18 10 44l-13 33q-26-14-43-39-16-22-21-46z","#c4cba3")
    + wash("M938 222q21-14 40-8l24 15q13 16 12 38l-11 34q-20-12-36-34-20-24-29-45z","#d5d5ae")
    + wash("M1080 302q38-47 73-57 28-9 67-9l-18 19q-42 26-99 49-17 6-23-2z","#ccd1aa")
    + wash("M1161 323q51-36 114-50 45-7 79-3l8 21q-7 19-24 30-68-5-119 3z","#c1cba1")
    + wash("M1392 242q54-51 117-43 42 5 64 26l-9 102-83 29q-40-13-66-34z","#d0cbaa");
  const southLawns =
    wash("M895 552q39-69 90-98 57-31 119-15l41 34q-42 28-70 62-39 45-90 62-51 15-90-45z","#f5d1b6")
    + wash("M1007 659q69-30 143-28l56-4 43 8 11 35-25 41q-45 12-89-1-69-23-139-51z","#adc39c")
    + wash("M1068 816q48-10 92-3l61 23-51 63-93 15q-27-73-9-98z","#b9cba7")
    + wash("M736 851q33-37 73-30l43 55-28 37-119-2z","#c4cda8");
  return residentialLawns + centralLots + schoolYard + southLawns
    + wall(724,284,743,222,7) + wall(749,206,778,151,8) + wall(785,146,865,118,8)
    + wall(1003,96,1116,92,6) + wall(1202,103,1318,111,6)
    + wall(1427,128,1520,152,7) + wall(1523,154,1561,188,7)
    + wall(1100,364,1180,358,5) + wall(1211,358,1286,361,5)
    + wall(706,410,750,394,5) + wall(84,294,137,281,6) + wall(288,123,315,113,5)
    + wall(349,572,395,590,5) + wall(401,592,431,597,5)
    + flowerbed(952,259,34,"#ce9a84") + flowerbed(1084,279,30,"#d4aa87")
    + flowerbed(1223,312,40,"#e0b489") + flowerbed(1311,306,29)
    + flowerbed(1104,699,26) + flowerbed(1180,714,30,"#d29888")
    + flowerbed(384,603,34) + flowerbed(519,455,25) + flowerbed(116,355,26)
    + at(813,320,bikeShelter(),.91);
}

function shoreDetail() {
  const ripples: readonly [number,number,number][] = [
    [1528,514,.85],[1472,548,1.3],[1417,583,.9],[1400,630,.8],[1437,658,1.25],[1375,732,1.05],
    [1408,770,.8],[1348,804,1.15],[1313,850,.8],[1260,877,1.3],[1517,565,.62],[1391,700,.57],
  ];
  const stones: readonly [number,number,number][] = [[1541,474,.8],[1488,504,.5],[1460,519,.7],[1426,536,1],
    [1389,559,.7],[1350,615,.75],[1351,666,.6],[1351,709,.7],[1338,755,1],[1313,792,.7],[1247,852,.85]];
  const waterInk = ripples.map(([x,y,s])=>at(x,y,
    line("M-16 1q6 2 14-1 4-2 10-1m-16 6q5 1 11-1","#d4e7d6",1.5),s)).join("");
  const edges = stones.map(([x,y,s],i)=>asset("rock",x,y,s) + (i%2 ? "" :
    asset("rock",x+9,y+3,s*.59) + asset("reeds",x-5,y-2,s*.8))).join("");
  return waterInk + edges
    + line("M1308 558q11-10 24-14m-19 12 16-6m7-5 12-5m-2 35 5-7m-21 35 8-15m0 12 6-14","#a7ad90",1.6)
    + line("M1585 570q-26 8-51 21m-54 185-8 14m-75 70-32 19m-911 3 23-4m11-2 13-2","#b4bc99",1.3);
}

function willow() {
  return shadow(19) + path("M-2-1l4-31 5-4-4 35z","#a58c69","#79846b",1.2)
    + path("M-22-27q0-18 12-22 4-11 17-10 15 0 22 16 7 10 0 26-1-9-5-13 3 13-4 24 0-10-4-17-1 13-8 21 2-13-1-22-4 10-11 17 2-12 0-17-3 10-10 17 2-10 1-20-6 9-11 13z","#96b299","#7e9a85",1.5)
    + path("M-20-31q2-12 12-16 7-12 20-8 11 3 15 11-10-6-13 3-4-9-12-5-5 8-12 9z","#b2c5a4")
    + line("M-13-37q-6 8-7 17m16-23q-5 15-3 25m11-27q4 10 2 26m9-23q7 8 7 21","#7d9f8a",1.35);
}

type Rect = readonly [number,number,number,number];
type SceneObject = { y: number; art: string };

function neighbourhoods() {
  const objects: SceneObject[] = [];
  const occupied: Rect[] = [
    [147,143,272,248],[316,72,419,158],[478,110,586,194],[552,203,670,285],
    [784,137,914,221],[998,103,1195,215],[1253,149,1381,229],[1344,219,1568,338],
    [429,391,548,466],[150,489,305,568],[395,671,505,760],[645,650,782,747],
    [844,737,980,838],[1140,712,1281,782],[1291,547,1364,582],
    [968,336,1048,372],[620,529,686,587],[902,669,967,713],[386,300,435,352],
  ];
  const roads = TOWN_ROADS.flatMap(r => Array.from({length:65},(_,i) => pointOnTownRoad(r.from,r.to,i/64)!));
  const clear = (area: Rect) => {
    const [l,t,r,b]=area;
    return !occupied.some(([x1,y1,x2,y2]) => l<x2 && r>x1 && t<y2 && b>y1)
      && !roads.some(p => p.x>l-10 && p.x<r+10 && p.y>t-10 && p.y<b+10);
  };
  // Small secondary buildings line the real streets. Their quieter roof
  // colours and footprints keep the named, interactive places recognisable.
  const neighbours: readonly [number,number,number,number][] = [
    [50,199,.76,1],[101,180,.89,0],[122,221,.74,1],[289,170,.73,1],[450,114,.72,0],[447,160,.71,1],
    [602,126,.79,0],[650,161,.94,1],[701,179,.76,0],[76,324,.92,0],[128,335,.87,1],[184,357,.89,0],
    [251,367,.74,1],[303,271,.72,0],[386,261,.71,1],[556,267,.72,1],[707,311,.76,0],
    [547,414,.85,2],[597,429,1.04,0],[653,424,1.05,1],[716,427,.91,0],[584,460,.74,1],[691,467,.88,2],
    [184,469,.78,0],[232,465,.78,1],[360,539,.84,1],[411,559,.96,2],[477,575,1.03,2],[526,578,.78,1],
    [57,613,.79,0],[101,632,.87,1],[135,650,.81,2],[168,743,.93,1],[224,752,1.01,0],[281,774,.92,2],
    [335,775,.84,0],[313,691,.84,2],[373,700,.8,1],[567,756,.93,2],[604,780,.77,1],[555,830,.8,0],
    [707,860,.85,1],[771,843,.94,0],[822,832,.8,2],[782,503,.76,0],
    [1435,151,.66,0],[1490,163,.74,1],[1052,493,.72,0],[1085,512,.64,1],
    [1510,833,.72,1],[1571,820,.79,0],[1530,885,.76,0],
  ];
  for (const [x,y,s,style] of neighbours) {
    const bounds: Rect = [x-27*s,y-47*s,x+37*s,y+3*s];
    if (!clear(bounds)) continue;
    occupied.push(bounds);
    const name = ["timber","tile","shop"][style]!;
    objects.push({y,art:asset("house-"+name,x,y,s)});
  }
  const types = {
    woods: ["pine","linden","cypress","pear","linden"],
    garden: ["pear","linden","cherry","pear","linden"],
    avenue: ["cherry","pear","linden","cherry","pear"],
    ridge: ["pine","cypress","pine","pear","linden"],
  };
  const groves: readonly [number,number,number,keyof typeof types,number][] = [
    [25,140,.73,"ridge",6],[66,124,.59,"ridge",5],[255,96,.53,"ridge",5],[310,87,.49,"ridge",4],
    [654,92,.64,"ridge",6],[739,107,.69,"ridge",6],[823,97,.59,"ridge",6],[1192,83,.47,"ridge",5],[1542,97,.62,"ridge",7],
    [19,256,.92,"woods",7],[82,263,.69,"garden",5],[119,266,.74,"garden",5],[286,211,.7,"garden",4],
    [421,201,.77,"garden",4],[478,101,.56,"ridge",4],[623,192,.65,"garden",4],[684,234,.77,"garden",7],
    [752,274,.75,"woods",5],[714,330,.66,"garden",5],[568,308,.6,"garden",4],[459,292,.6,"garden",3],
    [170,315,.86,"garden",5],[252,335,.76,"garden",4],[309,366,.72,"woods",5],
    [41,352,.75,"ridge",5],[23,518,.79,"woods",6],[91,550,.79,"garden",7],[151,476,.67,"garden",4],
    [267,411,.8,"garden",5],[350,422,.66,"garden",4],[481,377,.65,"garden",4],[535,383,.6,"woods",4],
    [674,384,.53,"garden",4],[740,466,.64,"garden",5],[614,488,.64,"garden",3],[332,562,.74,"garden",4],
    [439,521,.64,"garden",4],[384,611,.63,"garden",4],[533,598,.63,"garden",4],
    [809,137,.67,"avenue",6],[957,126,.69,"avenue",8],[1157,102,.59,"ridge",7],[1253,132,.73,"avenue",6],
    [1411,136,.68,"ridge",6],[1543,194,.7,"ridge",7],[1580,278,.76,"ridge",7],
    [773,234,.8,"avenue",4],[847,317,.78,"avenue",4],[900,349,.71,"avenue",4],
    [982,260,.64,"garden",5],[1139,258,.66,"garden",5],[1270,300,.63,"avenue",6],
    [1391,367,.63,"avenue",5],[1512,372,.79,"avenue",6],[1533,416,.76,"garden",4],
    [817,419,.85,"woods",6],[887,481,.99,"woods",7],[932,489,.8,"woods",5],[974,460,.76,"woods",4],
    [1011,537,.8,"woods",5],[1079,560,.86,"garden",6],[1145,511,.7,"garden",5],
    [1259,445,.87,"woods",6],[1327,450,1.14,"woods",7],[1396,458,.98,"woods",7],[1440,425,.91,"garden",5],
    [863,565,.76,"woods",6],[888,622,.93,"garden",6],[785,612,.63,"garden",4],
    [375,685,.63,"garden",5],[622,684,.65,"garden",4],[668,640,.55,"garden",4],
    [29,639,.85,"woods",5],[89,606,.62,"garden",4],[201,690,.68,"garden",5],
    [11,805,.97,"woods",7],[103,818,1.06,"woods",6],[148,838,.84,"garden",5],
    [332,840,.91,"woods",7],[441,851,.89,"garden",5],[493,814,.78,"garden",4],
    [613,842,.93,"woods",6],[651,886,.95,"woods",6],[799,889,.94,"woods",5],
    [1055,834,1.04,"woods",6],[1100,862,.96,"woods",6],[1151,833,.77,"garden",4],
    [1097,660,.78,"avenue",6],[1160,664,.8,"avenue",5],[1228,687,.84,"garden",6],
    [1487,645,.65,"woods",4],[1553,587,.71,"woods",5],[1521,799,.73,"ridge",5],[1451,865,.85,"woods",6],
  ];
  const spread: readonly [number,number,number][] = [
    [-24,-12,.79],[4,-18,.9],[28,-9,.85],[-8,0,1.09],[17,9,.98],[-34,8,.94],[2,18,.79],[40,13,.64],
  ];
  for (const [index,[cx,cy,scale,kind,count]] of groves.entries()) {
    const family=types[kind];
    for (let j=0;j<count;j++) {
      const [dx,dy,size]=spread[j]!;
      const x=Math.round(cx + dx*scale*(index%2?1:-1)), y=Math.round(cy+dy*scale);
      const s=Math.round(size*scale*100)/100;
      if (!clear([x-14*s,y-43*s,x+14*s,y+2*s])) continue;
      objects.push({y,art:asset(family[(j+index*3)%family.length]!,x,y,s)});
    }
  }
  for (const [x,y,s] of [[1375,526,.85],[1328,636,.89],[1311,796,.91],[1183,883,1.04],[1509,597,.81]]) {
    objects.push({y:y!,art:asset("willow",x!,y!,s!)});
  }
  return objects.sort((a,b)=>a.y-b.y).map(o=>o.art).join("");
}

function verge() {
  // Short marks in the grass and the occasional lamp are placed in clearings,
  // preserving the distinction between continuous streets and garden details.
  const tufts: readonly [number,number][] = [
    [23,313],[55,279],[73,289],[144,384],[163,398],[244,313],[275,302],[331,344],[363,218],[393,205],
    [451,238],[596,334],[668,269],[680,277],[727,226],[753,302],[794,348],[838,336],[919,320],[957,277],
    [1048,270],[1082,315],[1120,307],[1182,273],[1291,283],[1375,209],[1399,192],[1477,203],[1566,343],
    [18,582],[41,570],[109,470],[150,447],[180,435],[257,455],[354,473],[371,481],[503,529],[557,501],
    [588,476],[627,456],[743,482],[770,473],[793,493],[845,531],[855,525],[897,561],[948,538],[980,524],
    [1037,566],[1064,575],[1135,552],[1219,482],[1285,485],[1301,492],[1403,485],[1432,471],[1514,436],
    [47,674],[247,638],[288,656],[355,649],[447,670],[497,695],[582,707],[626,698],[638,709],
    [761,780],[786,762],[851,702],[959,653],[1045,648],[1088,680],[1183,682],[1215,667],[1249,738],
    [1110,790],[1065,809],[1155,844],[1235,846],[1349,848],[1474,860],[1553,806],[594,879],
    [446,814],[415,824],[369,877],[287,844],[243,852],[158,807],[591,580],[811,674],
  ];
  return tufts.map(([x,y],i) => asset(i%8===0?"flowers":i%3===0?"moss":"grass",x,y,.69+(i%4)*.14)).join("")
    + asset("lamp",469,352,.8) + asset("lamp",729,377,.82) + asset("lamp",400,456,.72)
    + asset("lamp",546,520,.75) + asset("lamp",750,582,.77) + asset("lamp",864,653,.73)
    + asset("lamp",1190,367,.77) + asset("bench",1127,317,.69)
    + asset("bench",1173,568,.77) + asset("bench",1078,701,.71) + asset("bench",718,664,.65)
    + asset("bike",876,225,.63);
}

export const TOWN_TERRAIN_SVG = `<g stroke-linecap="round" stroke-linejoin="round" pointer-events="none">${definitions}${terrain()}${gardens()}${shoreDetail()}${neighbourhoods()}${verge()}</g>`;
export const TOWN_ROADS_SVG = paintRoads();
// Each layer is an independent SVG document. The interactive foreground
// still needs the symbols for its lamps, planters and benches.
export const TOWN_BUILDINGS_SVG = `<g stroke-linecap="round" stroke-linejoin="round">${definitions}${paintBuildings()}</g>`;
