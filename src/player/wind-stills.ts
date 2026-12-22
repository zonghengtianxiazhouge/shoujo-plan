import { postcardColumns, postcardFile, postcardIds } from "./atlas-files.ts";
import { atlasImage } from "./atlas-image.ts";
import { element } from "./reading-elements.ts";

/** Prints of places, not invented photos of events. Decode one contact sheet
 * on first use. Only the open page and visible thumbnails retain a canvas. */
export function placePrints(){
  const rows=Math.ceil(postcardIds.length/postcardColumns);
  let sheet:Promise<ImageBitmap|undefined>|undefined;
  const visible=new Set<HTMLCanvasElement>();
  const observer=new IntersectionObserver(changes=>{
    for(const entry of changes){
      const print=entry.target as HTMLCanvasElement;
      if(!entry.isIntersecting){
        if(visible.delete(print))print.width=print.height=0;
        continue;
      }
      visible.add(print);
      sheet??=atlasImage(postcardFile).catch(()=>{
        console.warn("手账地点照片加载失败。");return undefined;
      });
      void sheet.then(image=>{
        if(!visible.has(print))return;
        if(!image){print.dispatchEvent(new Event("error"));return;}
        const i=Number(print.dataset.cell),w=image.width/postcardColumns,h=image.height/rows;
        const small=!!print.closest(".wind-list");
        print.width=small?208:w;print.height=small?117:h;
        print.getContext("2d")!.drawImage(image,i%postcardColumns*w,Math.floor(i/postcardColumns)*h,w,h,0,0,print.width,print.height);
      });
    }
  });
  function picture(site?:string){
    const i=site?postcardIds.indexOf(site):-1;
    if(i<0)return;
    const print=element("canvas","wind-still");
    print.width=print.height=0;
    print.ariaHidden="true";print.dataset.cell=String(i);
    observer.observe(print);
    return print;
  }
  function clear(){
    observer.disconnect();visible.clear();
  }
  function dispose(){
    clear();void sheet?.then(image=>image?.close());sheet=undefined;
  }
  return {picture,clear,dispose};
}
