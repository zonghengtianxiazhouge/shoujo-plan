import { clickLens } from "./camera-controls.mjs";
// Record the browser framebuffer; timestamps keep animations at real speed.
import {spawn} from "node:child_process";
import {once} from "node:events";
import assert from "node:assert/strict";
import {samplesAt} from "./samples.mjs";
import {relaxed} from "./relaxed.mjs";
import {go,loadFile,settings,startTown} from "../frontend-browser.mjs";
import {browserRun,wait,out,report} from "./harness.mjs";

const mode=process.argv[2]??"game";
const compare=mode==="read-1"||mode==="read-3";
if(!compare&&!["game","studio","routine","postures"].includes(mode))throw Error("game | studio | routine | read-1 | read-3 | postures");
const fps=30;
await browserRun(async(page,base,context)=>{
  const client=await context.newCDPSession(page);
  const encode=spawn(process.env.FFMPEG||"ffmpeg",["-loglevel","error","-y","-f","image2pipe","-framerate",String(fps),
    "-c:v","mjpeg","-i","pipe:0","-an","-vf","format=yuv420p","-c:v","libx264","-crf","18","-preset","veryfast",
    "-movflags","+faststart",out+"/"+mode+".mp4"],{stdio:["pipe","ignore","inherit"]});
  const done=once(encode,"exit");
  let part,frames=0;
  const chapters=[];
  const hold=s=>page.waitForTimeout(s*1000);
  const el=s=>page.locator(s);
  async function take(name,action){
    console.log(name,frames);
    const start=frames;
    part={};
    await action();
    part=undefined;
    if(frames<=start)throw Error("无录屏帧："+name);
    chapters.push({name,seconds:+(start/fps).toFixed(2),frames:frames-start});
  }
  client.on("Page.screencastFrame",({data,metadata,sessionId})=>{
    void client.send("Page.screencastFrameAck",{sessionId});
    if(!part)return;
    part.first??=metadata.timestamp;
    part.start??=frames;
    const next=part.start+Math.floor((metadata.timestamp-part.first)*fps);
    if(next>=frames){
      const bytes=Buffer.from(data,"base64");
      while(frames<=next){encode.stdin.write(frames===next?bytes:part.last);frames++;}
      part.last=bytes;
    }
  });
  const single=mode==="studio";
  await page.goto(base+(single?"studio.html?single&meter":compare?"studio.html?meter":"life.html?meter"));
  if(!single&&!compare)await startTown(page);
  await wait(page,{clip:"write"});
  await client.send("Page.startScreencast",{format:"jpeg",quality:91,everyNthFrame:1});
  try{
    if(compare){
      await el("#clip").selectOption("read");
      if(mode==="read-3"){await el("#roll").click();await el("#roll").click();}
      await wait(page,{family:"read"});await hold(.5);
      await page.addStyleTag({content:".tools,footer label:not(:first-of-type),#quality{display:none}"});
      await el("#seek").evaluate(s=>{s.value=0;s.oninput();});
      await take("图书馆 · 两分钟片段开头 75 秒",async()=>{
        const lens=key=>el("#lens").selectOption(key);
        await hold(4);await lens("hands");await hold(8);
        await lens("close");await hold(12);
        await lens("hands");await hold(10);
        await lens("life");await hold(16);
        await lens("hands");await hold(12);
        await lens("close");await hold(8);
        await lens("life");await hold(5);
      });
    }else if(mode==="postures"){
      await relaxed(page,take);
      await page.goto(base+"studio.html?single&meter");
      await wait(page,{clip:"write"});
      for(const clip of ["walk__passing","jog__near"]){
        await el("#clip").selectOption(clip);await wait(page,{clip});await hold(.45);
        await el("#seek").evaluate(s=>{s.value=0;s.oninput();});
        await take("检片室 · "+clip,()=>hold(5.95));
      }
    }else if(mode==="routine"){
      await take("正式游戏 · 原速准备课程与换页",async()=>{
        const lens=key=>clickLens(page,key);
        const until=sec=>page.waitForFunction(t=>window.current.elapsed>=t,sec,{timeout:65000});
        await until(2);await lens("hands");
        await until(9);await lens("life");
        await until(26);await lens("hands");
        await until(42);await lens("life");
        await until(58);await lens("close");
        await until(76);await lens("life");
        await until(93);await lens("hands");
        await until(135);await lens("life");
        await until(140);
      });
      const events=await page.evaluate(()=>window.events);
      const clips=new Set(events.map(f=>f.clip));
      assert.ok(clips.has("write__page")&&clips.has("write__alt_base"));
      assert.ok(events.every(f=>f.action==="prepare"&&f.rate===1&&!f.paused));
      await report("routine",events.map(({elapsed,clip,frame,ink})=>({elapsed,clip,frame,ink})));
    }else if(mode==="game"){
      const {samples}=samplesAt([0,73,104,119,141,226,240,263.8,728.75,809,865,1094.3,1110,1546,8422,14098]);
      const at=async (n,action)=>{
        await loadFile(page,samples.get(n));await page.evaluate(()=>window.current=null);
        await go(page,"observe");await wait(page,{action});await hold(.38);
      };
      const rate=n=>el("#speed").selectOption(String(n));
      const lens=key=>clickLens(page,key);
      await at(0,"prepare");
      await take("周日傍晚 · 写字和暂停切换",async()=>{
        await hold(3);await lens("hands");await hold(6);
        await el("#clock-pause").click();await hold(.6);
        await el("[data-mode=text]").click();await hold(1.3);
        await el("[data-mode='3d']").click();await lens("life");await hold(.8);
        await el("#clock-pause").click();
      });
      await take("玩家交流 · 离线回复",async()=>{
        await el("#words").fill("澪，今天过得怎么样？");await hold(.65);await el("#words").press("Enter");
        await hold(.95);await settings(page,"general");await hold(.65);
        await el("#advance-hour").click();
        await el("#settings-note").filter({hasText:"已推进一小时"}).waitFor();
        await hold(.45);await go(page,"observe");
        await el("#reply-preview p").waitFor();await hold(2.8);
      });
      for(const [m,key,title,seconds] of [[73,"shower","浴室门外",1.7],[119,"tidy","整理被褥",5.6],
        [141,"sketch","速写",4.8],[226,"cook","备菜",5],[240,"cook","煮饭",3.7]]){
        await at(m,key);await take(title,()=>hold(seconds));
      }
      await at(263.8,"eat-home");await take("晚饭到入睡 · 30×",async()=>{
        await rate(30);await wait(page,{family:"sleep"});await hold(2.4);
      });
      await at(728.75,"sleep");await take("次日清晨 · 起床喝水",async()=>{
        await rate(30);await wait(page,{clip:"drink"});await rate(1);await hold(3.7);
      });
      await at(809,"idle");await take("公寓到教室 · 120×",async()=>{
        await rate("custom");await el("#speed-value").fill("120");await el("#speed-value").press("Enter");
        await wait(page,{place:"classroom"});await hold(1);
      });
      await at(865,"morning-class");await take("上午的课",()=>hold(4));
      await at(1094.3,"staples");await take("超市购物",async()=>{await rate(30);await wait(page,{clip:"buy"});await hold(3.9);});
      await at(1110,"listen-rain");await take("窗边听雨",()=>hold(4));
      await at(1546,"balcony-view");await take("阳台活动被打断 · 重新选书读",async()=>{
        await rate(30);await wait(page,{family:"read"});await hold(3);
      });
      for(const [m,key,title,seconds] of [[8422,"library-read","图书馆读书",4],[14098,"eat-lunch","食堂午餐",6],
        [9839,"shared-reading","赴约 · 和诗织交流",9.4],[10080,"talk-old-friend","赴约 · 与千夏谈心",6]]){
        await at(m,key);await take(title,()=>hold(seconds));
      }
    }else{
      const preview=async (clip,seconds,lens="life")=>{
        await el("#lens").selectOption("life");
        await el("#clip").selectOption(clip);
        await wait(page,{clip});await el("#lens").selectOption(lens);
        await hold(.55);
        await el("#seek").evaluate(s=>{s.value=0;s.oninput();});
        await take(clip+" · "+lens,()=>hold(seconds));
      };
      for(const args of [["stand",2],["turn",3],["wave",2.9],["walk",3.6],["sit_down",1.72],
        ["bench",2.4],["rise",1.49],["lie_down",4],["sleep",3],["get_up",3.96],
        ["write",7,"hands"],["draw",6,"hands"],["read",3],["flip",3,"hands"],
        ["cook_prep",4.5],["make_bed",5.1]])await preview(...args);
      await el("#clip").selectOption("breathe");await el("#lens").selectOption("close");
      await hold(.48);
      await take("眼睑与眉眼的过渡",async()=>{
        for(const id of ["Calm","Smile","Tired","Sad","Surprise","Upset","Calm"]){
          await el("#emotion").selectOption(id);await hold(1.48);
        }
      });
      await preview("talk",4,"close");
    }
    await report(mode+"-chapters",chapters);
  }finally{
    await client.send("Page.stopScreencast");
    encode.stdin.end();const [code]=await done;
    if(code!==0)throw Error("ffmpeg: "+code);
  }
},compare?{width:960,height:984}:{width:1600,height:900});
