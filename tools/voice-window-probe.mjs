// Transport experiment, not a naturalness sample. Write an entirely invented
// picture-book conversation through normal turns. Only the ending is live.
// No saved file, external text or other model's history can be supplied.
import assert from "node:assert/strict";
import { localCapacity,providerPayload,providerPresets } from "../src/adapters/provider-api.ts";
import { latest,voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { interactionView } from "../src/interaction/state.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { settle } from "./voice-chapter-journey.mjs";

const streets=["旧渡口","钟表铺","山里的邮局","南门的洗衣店","河堤上的停车场","旧汽车站","风车坡","铺满落叶的操场","露天电影院","卖冰的杂货店","灯塔下面的书摊"];
const objects=["格子手套","杏色的信封","蓝莓布丁","小风车","玻璃杯","紫色的绒帽","装着弹珠的铁皮盒","一只发条鸭子","印着月亮的雨伞"];
const events=["小朋友把画纸倒过来给大人看","戴草帽的人正弯着腰追一张车票","黑猫蹲在纸箱上舔爪子","两个人一本正经地互换鞋带","卖糖人的小摊被风吹得东摇西晃","一辆空车停下来等着什么人","有个穿背带裤的小姑娘在给花撑伞","两只白鸽抢一颗米粒","一台收音机摆在折叠凳上"];
function pair(i){
  if(i===0)return ["我叫晚风。这沓旧照片都是我瞎编的故事，听听就好。","好啊，你挑一张开始。"];
  // Keep both probes out of the separately recallable first encounter.
  if(i===4)return ["插一句，我小时候在海边捡到一块绿玻璃，给它起了个名字叫「潮汐饼」。","潮汐饼？听着有点饿了。你是怎么想到这个名字的？"];
  const page="第"+(i+1)+"张",street=streets[Math.floor(i/9)],item=objects[i%9],event=events[(i*5+Math.floor(i/9))%9];
  const extra=i===53?"插一句，上次我说的那张戏票，其实是压在针线盒底下的。":"";
  return [extra+page+"那张照片的背后写着「"+street+"」，可画面里并没有清楚的招牌。倒是能看见"+event+"。"+
    "我把照片斜过来的时候，才瞧见角落里有个东西，像是"+item+"。下面有几笔被橡皮擦过的字，最末一个字好像是个‘等’。"+
    "我就开始想，会不会这地方每到傍晚就有人来，随手放下一样东西，然后走得远远的等人捡走。也不一定是故意的，有可能是后来洗照片的人拿错了袋子。"+
    "要是把它夹进前面那本册子里，我还想空出半页来，留给第一个认出这里的人。你要先看哪一处？",
    "我想看看"+item+"附近的影子。要是光线从相反的方向照过来，弄不好你看到的是玻璃窗里映出来的东西。"+
    "不过你说"+event+"，我倒是更在意拍照片的人怎么会正好撞上这一幕。"+
    "我想象的"+street+"跟这张照片还真不一样。你先别把背后的字都告诉我，让我自己再看一会儿。等看到最后一张，再把这几张连起来试试。"];
}

export function desktopRoute(route){
  const config={...providerPresets.openai,effort:route.effort};
  return {capacity:localCapacity(config,route.model),transportLimitBytes:256*1024,
    measure(system,prompt,history,output,voicePrefix){
      const {body,outputTokens}=providerPayload(config,route.model,system,prompt,output,history,voicePrefix);
      return {bytes:Buffer.byteLength(JSON.stringify(body)),outputTokens};
    }};
}
export async function paperTown(){
  const e=town.start(20261206,"aoniwa");
  for(let i=0;i<99;i++){
    // Keep the whole pressure tape in the same available activity.
    e.advanceVirtual(i===0?36*60000:20000);
    const [input,say]=pair(i),id="postcard-"+i;
    await settle(e,id,{voiceAssociations:true,async respond(r){
      const talk={items:[],scope:"personal",about:null,idea:null,
        association:{who:"pair",topic:"ordinary",askingBack:false,recall:[],signals:[]}};
      return {text:JSON.stringify(r.task==="understand"?talk:{say,refs:[]})};
    }},input);
    const s=interactionView(e);
    assert.equal(s.jobs["v-"+id]?.status,"done",s.jobs["v-"+id]?.error??id);
    assert.equal(latest(e).reply?.text,say);
  }
  return town.restore(readManualSave(writeManualSave(e.snapshot())));
}

// A word's origin can fall outside the listener's two most recent lines.
// Check the actual scope delivered to the speaker, not a keyword match.
export async function sourceTrials(run){
  const townBefore=await paperTown();
  const pairs=[
    ["那块玻璃的名字，是你给取的还是我给取的？","你今天早上出门前做的最后一件事是什么？"],
    ["一开始听着那个名字就说有点饿，那句话是咱俩谁说的来着？","你今天早上总共吃了几口？"],
    ["我分不清了，谁先叫它潮汐饼的？","你上周五坐的哪趟车？"],
    ["给花撑伞的是你先提起来的还是我啊？","你昨晚回来的时候有谁给你撑伞吗？"],
    ["等等，忘问了。那块玻璃的名字，是你给取的还是我给取的？","等等，忘问了。你昨天放学走的是哪条路？"],
    ["说想看影子的那个是我吗？","你昨天在那家店里看见什么了？"],
    ["谁先想的这名字啊？","你今天午饭坐谁旁边了？"],
    ["我小时候给捡来的东西起了什么名来着？","你今天中午几点吃完饭的？"]
  ];
  for(const [n,pair] of pairs.entries())for(const [k,words] of pair.entries()){
    const expected={scope:k?"past":"personal"},id="source-"+n+"-"+k;
    await run({id,group:"source",words,expected},async port=>{
      const e=town.restore(townBefore.snapshot());
      await settle(e,id,port,words,true);
      const s=interactionView(e);
      assert.equal(s.jobs["u-"+id].status,"done",s.jobs["u-"+id].error??id);
      const actual={scope:s.turns[id].receipt.scope};
      return {actual,exact:expected.scope===actual.scope};
    });
  }
}

export async function longWindow(play,route){
  const e=await paperTown();
  let current=e.snapshot();
  for(const [i,line] of [
    "我忽然想不起来了，我小时候给海边捡的那块绿玻璃取了什么名字？",
    "我还插嘴说了一件事。那张戏票当时压在哪儿了？",
    "翻了这么多张，你最喜欢哪一处？",
    "今天先收到这儿吧。你刚才提的那一处，我下回再补张近照。",
    "等等，忘问了。那块玻璃的名字，是你给取的还是我给取的？",
    "一开始听着那个名字就说有点饿，那句话是咱俩谁说的来着？",
    "你这么一说我也真有点馋了。你平时饿了想吃点什么？",
    "好啦，今天真的收摊了。回头见。"
  ].entries()){
    const {row,snapshot}=await play(current,["pages-"+(99+i),"long-window",line],route);
    assert.ok(row.steps.every(x=>x==="done"));
    if(route.model!=="offline"){
      assert.ok(row.mode==="model"&&(row.verbatim||row.silent));
      const expr=row.calls.find(c=>c.task==="express");
      assert.equal(expr.window.available,99+i);
      assert.equal(expr.window.retained,99+i);
      console.log(expr.window.retained+"/"+expr.window.available,expr.window.cut,expr.usage.cached,expr.usage.input);
    }
    current=snapshot;
  }
}
