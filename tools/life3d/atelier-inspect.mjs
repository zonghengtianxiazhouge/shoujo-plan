import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const [out,width,...keys]=process.argv.slice(2);
const dir=path.resolve('../'+out);fs.mkdirSync(dir,{recursive:true});
const rows=fs.readFileSync('tools/life3d/atelier-shots.txt','utf8').trim().split(/\r?\n/).map(x=>x.split(' '));
const high=process.env.ATELIER_BEFORE==='1';
const live=await build({stdin:{contents:`import {createStage} from './tools/life3d/atelier-stage.ts';
 import {compose} from './src/life3d/atelier-camera.ts';
 window.compose=compose;window.stage=createStage(document.querySelector('canvas'));`,resolveDir:process.cwd()},bundle:true,write:false,minify:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:['--enable-unsafe-swiftshader']});
try{
const p=await browser.newPage({viewport:{width:+width,height:Math.round(+width*9/16)}});
p.on('console',m=>{if(!m.text().includes('GPU stall'))console.log(m.type(),m.text().slice(0,1100))});
p.on('pageerror',err=>console.error(err.stack));
await p.route('**/*',route=>{
 const url=new URL(route.request().url());
 if(url.origin!=='http://town.local')return route.abort();
 if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<style>*{margin:0}canvas{width:100%;height:100%}</style><canvas></canvas><script src="/scene.js"></script>'});
 if(url.pathname==='/scene.js')return route.fulfill({contentType:'application/javascript',body:live.outputFiles[0].text});
 if(url.pathname.startsWith('/life3d/'))return route.fulfill({path:'assets'+url.pathname});
 return route.fulfill({status:404,body:''});
});
await p.goto('http://town.local/?meter');
await p.evaluate(async high=>{const s=await window.stage; s.detail(!high);document.querySelector('canvas').addEventListener('life-frame',e=>window.info=e.detail)},high);
for(const name of keys){
 const row=rows.find(a=>a[0]===name);
 if(!row)throw Error(name);
 const {frame,raw}=await p.evaluate(async([_,place,anchor,hour,clip,t,custom,wet])=>{
  const s=await window.stage;s.reset();window.info=null;
  const node=s.locations[place].anchors[anchor],saved={...node};
  if(custom&&custom!=='-'){
    let a=custom.split(',').map(Number);Object.assign(node,{camera:a.slice(0,3),target:a.slice(3,6),fov:a[6],position:a.slice(7,10),yaw:a[10]});
  }
  if(custom&&custom!=='-'){s.locations[place].anchors.artView=node;anchor='artView'}
  Object.assign(node,window.compose(place,anchor,node));
  const priv=anchor==='privacy';
  await s.update({town:{id:'lead',location:place,action:null,concurrent:[],present:[],expression:'Calm',journey:null},
   shot:{place,anchor,sequence:priv?[]:[clip],reverse:false,leg:-1,private:priv,layered:false},time:+hour*3600000,rate:1,paused:true,weather:wet?'rain':'dry'});
  s.seek(+t);let timer=performance.now();
  while(!window.info){if(performance.now()-timer>35000)throw Error('frame timeout');s.frame(0);if(!window.info)await new Promise(resolve=>requestAnimationFrame(resolve))}
  const raw=document.querySelector('canvas').toDataURL().split(',')[1];Object.assign(node,saved);delete s.locations[place].anchors.artView;return {frame:window.info,raw};
 },row);
 if(frame.atelier===high||frame.visible===(frame.anchor==='privacy')||frame.relight?.issues?.length)throw Error('unexpected render: '+name);
 console.log(name,frame.renderQuality,frame.place,frame.anchor,frame.clip,frame.drawCalls,frame.triangles,frame.visible,raw.length);
 fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(raw,'base64'));
 fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(frame));
}
await p.evaluate(async()=>{(await window.stage).dispose()});
}finally{await browser.close()}
