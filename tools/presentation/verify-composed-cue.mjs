// External real-player test. Read actual screen pixels, never override Core, RAF, drawables or game state.
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
const bytes = (result) => Buffer.from(result.data,"base64");
async function decodeScreenPatch(b64){
  const raw=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const img=await createImageBitmap(new Blob([raw],{type:"image/png"}));
  try{
    const surface=new OffscreenCanvas(img.width,img.height);const ctx=surface.getContext("2d");ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,img.width,img.height).data;
    let binary="";for(let i=0;i<data.length;i++)binary+=String.fromCharCode(data[i]);return btoa(binary);
  }finally{img.close();}
}
function changedPixels(base,frame){
  assert.equal(frame.length,base.length);let count=0;
  for(let i=0;i<base.length;i+=4)if(Math.abs(base[i]-frame[i])>24||Math.abs(base[i+1]-frame[i+1])>24||Math.abs(base[i+2]-frame[i+2])>24)count++;
  return count;
}
export async function verifyComposedCue({file,ev,click,until,wait,pack,role,command,out,report,headless}){
  const spec=JSON.parse(await readFile(file,"utf8"));
  const scene=pack.scenes.find(s=>s.sceneInstanceId===pack.playerScenes[role==="primary"?0:1]);
  const lines=scene?.contentSnapshot.commands.filter(c=>c.kind==="line")??[];
  const index=lines.findIndex(l=>l.id===spec.line);assert.ok(index>0&&lines[index].actorId===spec.actor,"expected adjacent player cue and speaker");
  const norm=spec.region;assert.ok(Array.isArray(norm)&&norm.length===4&&norm.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  assert.ok(norm[2]>0&&norm[3]>0&&norm[0]+norm[2]<=1&&norm[1]+norm[3]<=1);
  if(headless)await command("Emulation.setDeviceMetricsOverride",{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await until(()=>ev('!!document.querySelector("button[data-act=next]")'),"ordinary player UI");
  assert.equal(await ev('!!document.querySelector("[data-part=branches],[data-part=seek],#author-file")'),false);
  await until(()=>ev('document.querySelectorAll(\'.story-cast-slot[data-render-state="live2d"]\').length==='+scene.contentSnapshot.actors.length),"original live models drew",60000);
  report.actors=scene.contentSnapshot.actors.map(a=>({id:a.actorId,renderer:a.renderer}));
  for(let n=0;n<index;n++){
    await until(()=>ev('document.querySelector("[data-part=count]").textContent.trim().startsWith('+JSON.stringify((n+1)+" / ")+')'),"ordinary line "+lines[n].id);
    await ev('if(document.querySelector("[data-part=line]").textContent!=='+JSON.stringify(lines[n].text)+')document.querySelector("button[data-act=next]").click()');
    await until(()=>ev('document.querySelector("[data-part=line]").textContent==='+JSON.stringify(lines[n].text)),"complete prior text");
    if(n+1<index)await click("button[data-act=next]");
  }
  await wait(400);
  const box=await ev('(()=>{const n=[...document.querySelectorAll(".story-cast-slot")].find(x=>x.dataset.actor==='+JSON.stringify(spec.actor)+');const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()');
  const region={x:Math.round(box[0]+box[2]*norm[0]),y:Math.round(box[1]+box[3]*norm[1]),width:Math.floor(box[2]*norm[2]),height:Math.floor(box[3]*norm[3]),scale:1};
  assert.ok(region.width>3&&region.height>3&&region.width*region.height<=65536,"localized region, not a full-screen change");
  const read=async()=>{const png=await command("Page.captureScreenshot",{format:"png",clip:region});return {png:bytes(png),rgba:Buffer.from(await ev('('+decodeScreenPatch.toString()+')('+JSON.stringify(png.data)+')'),"base64")};};
  const whole=()=>command("Page.captureScreenshot",{format:"png"}).then(bytes);const base=await read();
  await writeFile(join(out,"composed-before.png"),await whole());
  const start=performance.now();await click("button[data-act=next]");
  const frames=[];let best=0,peakCaptured,returned=false;
  while(performance.now()-start<6500){
    const f=await read(),elapsed=performance.now()-start, changed=changedPixels(base.rgba,f.rgba),fraction=changed/(base.rgba.length/4);
    const file='patch-'+String(frames.length).padStart(2,'0')+'.png';await writeFile(join(out,file),f.png);
    frames.push({elapsedMs:Math.round(elapsed),changed,fraction:+fraction.toFixed(4),file});
    if(fraction>best){best=fraction;if(fraction>=.06)peakCaptured=await whole();}
    if(best>=.06&&fraction<=.01&&elapsed>1100){returned=true;break;}
    await wait(75);
  }
  if(peakCaptured)await writeFile(join(out,"composed-raised.png"),peakCaptured);
  await writeFile(join(out,"composed-returned.png"),await whole());
  report.composedCue={scene:scene.sceneInstanceId,actor:spec.actor,line:spec.line,region,frames,peakFraction:best,returned,method:"Actual composed-screen PNGs with ordinary player controls, live subtitle and real elapsed time; no RAF, Core or renderer interception."};
  assert.equal(await ev('document.querySelector("[data-part=line]").textContent'),lines[index].text);
  assert.equal(await ev('document.querySelector("[data-part=subtitle]").getBoundingClientRect().height>0'),true);
  assert.ok(best>=.06&&returned,"foreground did not visibly enter and clear the documented empty-space region");
}
