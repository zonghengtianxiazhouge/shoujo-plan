import { TOWN_TERRAIN_SVG, TOWN_ROADS_SVG, TOWN_BUILDINGS_SVG } from "./town-map-art.ts";
import { TOWN_SITES } from "./town-map-layout.ts";

// Keep the immutable vector drawing in the image cache, not thousands of
// style/layout nodes in each open folio. Allow for the river beyond the map.
const svgNS="http://www.w3.org/2000/svg";
const sheets:Partial<Record<"terrain"|"buildings",string>>={};
function atlasLayer(layer:"terrain"|"buildings"){
  const image=document.createElementNS(svgNS,"image");
  if(!sheets[layer]){
    const art=layer==="terrain"?TOWN_TERRAIN_SVG+TOWN_ROADS_SVG:TOWN_BUILDINGS_SVG;
    sheets[layer]="data:image/svg+xml,"+encodeURIComponent(`<svg xmlns="${svgNS}" viewBox="-100 -100 1800 1100">${art}</svg>`);
  }
  image.setAttribute("x","-100");image.setAttribute("y","-100");
  image.setAttribute("width","1800");image.setAttribute("height","1100");
  image.setAttribute("pointer-events","none");image.setAttribute("aria-hidden","true");
  image.setAttribute("href",sheets[layer]);
  return image;
}

// Crop the same two layers at the recorded location. No live camera image
// or character marker belongs on a historical postcard.
export function postcard(){
  const image=document.createElementNS(svgNS,"svg");
  image.classList.add("scrap-map");image.setAttribute("aria-hidden","true");
  image.setAttribute("preserveAspectRatio","xMidYMid slice");
  return (site?:string)=>{
    if(!image.firstChild)image.append(atlasLayer("terrain"),atlasLayer("buildings"));
    const pos=site&&TOWN_SITES[site];
    const box=pos?[Math.max(0,Math.min(1240,pos.x-180)),Math.max(0,Math.min(700,pos.y-135)),360,200]:[0,0,1600,900];
    image.setAttribute("viewBox",box.join(" "));
    return image;
  };
}
