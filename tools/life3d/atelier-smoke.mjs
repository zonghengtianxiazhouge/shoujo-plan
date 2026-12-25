import {chromium} from 'playwright-core';import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:['--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:768,height:432},offline:true});
p.on('pageerror',e=>console.error('PAGE',e.message.slice(0,510)));
p.on('console',e=>{if(['error','warning'].includes(e.type())&&!/GPU stall/.test(e.text()))console.log(e.type(),e.text().slice(0,380))});

p.setDefaultTimeout(45000);
try{
await p.addInitScript(()=>{document.addEventListener('life-frame',e=>window.live=e.detail,true)});
const see=async(q,fn)=>{
 await p.waitForFunction(fn,null,{timeout:45000});
 const info=await p.evaluate(()=>{const {place,anchor,renderQuality,at,clip,visible}=live;return [place,anchor,renderQuality,at,clip,visible]});
 if(!info[5])throw Error('演员不可见: '+q);
 console.log(q,...info);
};
await p.goto(pathToFileURL(resolve(process.argv[2]||'dist/汐风日记/看场景.html')).href+'?meter');
await see('start',()=>window.live?.atelier&&live.clip==='write'&&live.elapsed>2.27);
await p.click('#play');await see('pause',()=>live.paused);
const cursor=await p.evaluate(()=>live.at);
await p.click('#grade');await see('before',()=>live.renderQuality==='high'&&!live.atelier);

await p.click('#grade');await see('after',()=>live.renderQuality==='enhanced'&&live.atelier);
await p.selectOption('#hour','21');await see('night',()=>live.time===75600000);
if(Math.abs((await p.evaluate(()=>live.at))-cursor)>.001)throw Error("paused pose changed");
await p.click('#rain');await see('wet',()=>live.rain);
await p.selectOption('#scene','left');await see('west',()=>live.anchor==='view-left'&&live.place==='room'&&live.atelier);
await p.click('#next');await see('east',()=>live.anchor==='view-right'&&live.place==='room'&&live.atelier);
await p.selectOption('#scene','studio2');await see('studio',()=>live.anchor==='view-studio2'&&live.place==='commerce');
await p.selectOption('#scene','class');await see('school',()=>live.place==='classroom'&&live.clip==='lesson');
await p.click('#hide');await p.waitForSelector('#show');
await p.click('#show');await p.selectOption('#scene','roof');await see('roof',()=>live.place==='rooftop');
await p.selectOption('#scene','sunset');await see('return',()=>live.place==='room'&&live.anchor==='desk');
await p.click('#play');await see('replay',()=>!live.paused&&live.at>2.18);
console.log('OK');
}finally{await browser.close()}
