// Opt-in billable exercise. Only controlled fictional scenes; never opens a game save.
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {join} from "node:path";
import {providerPresets,providerPayload,providerCompletion} from "../src/adapters/provider-api.ts";
import {characterSystem} from "../src/content/town/mind-prompts.ts";
import {turnResult} from "../src/interaction/mind/protocol.ts";

const out=process.argv[2];
if(!out||!process.env.OPENAI_API_KEY)throw Error("需要输出目录和已授权的环境连接");
await mkdir(out); // Never bill a run that would overwrite earlier evidence.
const model="gpt-6.2-sol",config={...providerPresets.openai,effort:"medium"};
let count=0;
export async function send(name,request){
  const {system,prompt,signal,settings}=request;
  const {body,url}=providerPayload(config,model,system,prompt,settings.maxOutput,[],true);
  if(url.href!=="https://api.openai.com/v1/responses"||body.store!==false||body.reasoning?.effort!=="medium")throw Error("模型参数与授权不符");
  const audit={name,request:body};
  const index=++count;
  const transport=async(target,init)=>{
    if(String(target)!==url.href)throw Error("unexpected endpoint");
    if(audit.sent)throw Error("禁止重复投递");
    audit.sent=true;
    const r=await fetch(target,{...init,redirect:"error"});
    const data=await r.clone().json();
    audit.http=r.status;
    if(!r.ok){audit.error=data.error?.code??"error";console.error("HTTP",r.status,audit.error);return r;}
    audit.model=data.model;audit.effort=data.reasoning?.effort;audit.status=data.status;audit.usage=data.usage;
    if(!(data.model===model||data.model?.startsWith(model+"-20"))||audit.effort!=="medium"||data.status!=="completed")throw Error("实际回执与指定模型/档位不符或未完成");
    return r;
  };
  try{
    const reply=await providerCompletion(config,model,process.env.OPENAI_API_KEY,system,prompt,settings.maxOutput,signal,transport,[],undefined,true);
    audit.raw=reply.text;
    if(["v22","v23","v24"].includes(process.argv[3])){
      console.log(index,name);
    }else if(process.argv[3]==="v21-chat"){
      let line;
      if(request.data.mind==="voice"){
        try{line=JSON.parse(reply.text).say;}catch{}
      }
      console.log(index,name,line===undefined?"":line||"（沉默）");
    }else console.log(index,name,audit.model,audit.effort,reply.text);
    return reply;
  } finally {
    await writeFile(join(out,String(index).padStart(3,"0")+".json"),JSON.stringify(audit,null,2),{flag:"wx"});
  }
}

const cases=[
  ["02B","18:21 公寓，独自在桌前整理明天的课本。",["喂喂喂","哎你真听得见啊？我在屏幕外头，你看不见我。","看得见啊，你不是在收拾课本吗？你那边听我说话是啥感觉，像有人在屋里说话吗？","我电脑上就有你坐在桌前的画面啊。我也是刚打开，看到底下能打字就试了一下。"]],
  ["03B","16:40 小镇超市。挑食材，购物篮里有一把面，身旁冷柜里有草莓牛奶。",["哎拿瓶草莓牛奶啊","对啊，我每次逛超市都顺手拿一瓶。你爱喝草莓牛奶吗？","在屏幕这头呢，你看不到我。话说你这面打算怎么煮？"]],
  ["05B","16:45 放学回家路上。写真馆台阶上有只胖橘猫。",["诶诶诶猫","去摸一下快","我没手啊","你看猫就行","我就是你面前那只猫"]],
  ["熟人吐槽","公寓，独自收拾书桌。平时已经能跟这道声音互怼。",["你猜怎么着，我今天又被叫去给他修打印机了","电源都没插，我还蹲那儿研究了半天。"]],
  ["教室耳语","高二教室，千夏就在身边，周围都是同学。已经认得这道声音。",["澪，你听我说","你现在跟千夏说，你旁边有个神仙，快。"]],
];
if(process.argv[3]==="v24"){
  const {trial24}=await import("./mind-v24.mjs");
  // Reuse only identical requests at the beginning of each independent scene.
  const archive=process.argv[6],positions=new Map();
  const deliver=async(name,r)=>{
    const id=name.replace(/-lead-(voice|judge)$/u,"");
    if(!archive||positions.get(id)===null)return send(name,r);
    const prior=JSON.parse(await readFile(join(archive,id+".json"),"utf8"));
    const i=positions.get(id)??0,n=prior.requests[i]?.n;
    if(Number.isSafeInteger(n)){
      const audit=JSON.parse(await readFile(join(archive,String(n).padStart(3,"0")+".json"),"utf8"));
      const {body}=providerPayload(config,model,r.system,r.prompt,r.settings.maxOutput,[],true);
      if(audit.name===name&&JSON.stringify(audit.request)===JSON.stringify(body)&&audit.sent&&audit.http===200&&
        audit.model===model&&audit.effort==="medium"&&audit.status==="completed"&&audit.raw){
        positions.set(id,i+1);console.log("同请求复用",name,n);return {text:audit.raw,replayed:n};
      }
    }
    positions.set(id,null);return send(name,r);
  };
  await trial24(out,deliver,Number(process.argv[4]),process.argv[5],process.argv[7]==="--join-last");
}else if(["v22","v23"].includes(process.argv[3])){
  const {trial22}=await import("./mind-v22.mjs");
  // Explicit prefix only: replay an interrupted run or retest a changed suffix.
  // The trial cap includes replayed slots; only new requests write billable audits.
  const archive=process.argv[3]==="v23"?process.argv[6]:undefined;
  const prefix=archive?Number(process.argv[7]):0;
  if(archive&&(!Number.isSafeInteger(prefix)||prefix<1||prefix>=Number(process.argv[4])))
    throw Error("须明确指定回放次数，且小于本次总上限");
  let replayed=0;
  const deliver=async(name,r)=>{
    if(replayed===prefix)return send(name,r);
    const prior=JSON.parse(await readFile(join(archive,String(++replayed).padStart(3,"0")+".json"),"utf8"));
    const {body}=providerPayload(config,model,r.system,r.prompt,r.settings.maxOutput,[],true);
    if(prior.name!==name||!prior.sent||JSON.stringify(prior.request)!==JSON.stringify(body)||
       prior.http!==200||prior.status!=="completed"||prior.model!==model||prior.effort!=="medium"||!prior.raw)
      throw Error("断点前请求或回执不一致，停止回放");
    if(replayed===prefix)console.log("已核对并复用",replayed,"次回执");
    return {text:prior.raw};
  };
  await trial22(out,deliver,Number(process.argv[4]),process.argv[5],process.argv[3]);
}else if(["v21","v21-chat","v21-opening"].includes(process.argv[3])){
  const {trial}=await import("./mind-v21.mjs");
  await trial(out,send,Number(process.argv[4]),process.argv[3]);
}else if(process.argv[3]==="nodes"){
  const {officialTown}=await import("../src/app/town-session.ts");
  const {bindMioSession}=await import("../src/app/mio-session.ts");
  const {directPower}=await import("../src/divine/runtime.ts");
  const {log}=await import("../src/interaction/mind/types.ts");
  const {stage}=await import("../src/interaction/mind/review.ts");
  const config=officialTown(),e=config.start(undefined,"aoniwa");
  const go=(day,hour=0,min=0)=>e.advanceVirtual(Date.UTC(2026,11,day,hour,min)-e.nowMs);
  go(9,13,5);
  const s=bindMioSession(e,config);
  let failure=false;
  try{
    s.ordinary({async respond(r){
      if(failure)throw Error("请求中止");
      try{return await send("节点-"+r.actor+"-"+r.data.mind,r);}
      catch(err){failure=true;throw err;}
    }});
    await s.say("澪，你看窗外，我说一分钟后就要下雨了，你信吗？");
    go(9,13,6);
    directPower(e,"rain-now",{operations:[{op:"weather.override",place:"classroom",weather:"rain"}]});
    await s.drain();
    await s.say("我再给你六十块，你等一下数数。");
    go(9,13,7);
    directPower(e,"gift-now",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:60}]});
    await s.drain();
    await s.say("我在电脑上还看得见你家里。你要是不乐意，我就不看了。");
    for(let day=10;day<=13&&!failure;day++){
      go(day);await s.settleOfflineDay(e.nowMs);
    }
    const entries=log(config.restore(e.snapshot()));
    const report={stage:stage(entries).map(x=>[x.key,x.from]),accepted:entries.map(e=>[e.kind,e.kind==="turn"?e.result?.say:e.kind==="judge"?e.changes:e.kind==="growth"?e.patch:null])};
    await writeFile(join(out,"节点.json"),JSON.stringify(report,null,2),{flag:"wx"});
    if(failure)throw Error("请求未完整完成");
  }finally{s.close();}
}else if(["lunch","talk","consider"].includes(process.argv[3])){
  const {officialTown}=await import("../src/app/town-session.ts");
  const {bindMioSession}=await import("../src/app/mio-session.ts");
  const {readManualSave,writeManualSave}=await import("../src/storage/schemas.ts");
  const {storyView}=await import("../src/story/runtime.ts");
  const {sendLifeInput}=await import("../src/life/runtime.ts");
  const {log}=await import("../src/interaction/mind/types.ts");
  const {surroundings}=await import("../src/interaction/mind/memory.ts");
  const {view}=await import("../src/adapters/mind-runner.ts");
  const config=officialTown(),at=(d,h,m=0)=>Date.UTC(2026,11,d,h,m);
  let failure=false,replayed=0;
  // Optional previous run: replay only through day 8. Day 9 uses fresh calls.
  const archive=process.argv[4];
  if(archive&&process.argv[3]!=="consider")throw Error("回放仅用于受控挂念分支");
  const open=(e,label)=>{
    const s=bindMioSession(e,config);
    s.ordinary({async respond(r){
      // This fixture supplies only the initial intention, never the invitation or the answer.
      if(process.argv[3]==="consider"&&label==="邀请"&&r.data.mind==="voice"){
        console.log("受控前提：澪愿意考虑，未发出邀请。");
        return {text:JSON.stringify({mind:"碰上了就问问吧。",say:"我自己问。",mood:null,do:{action:"intend_invite"}})};
      }
      if(failure)throw Error("服务不可用");
      try{
        const name=label+"-"+r.actor+"-"+r.data.mind;
        if(archive&&!label.startsWith("独处")&&r.at<=at(9,0)){
          let prior;
          do{
            prior=JSON.parse(await readFile(join(archive,String(++replayed).padStart(3,"0")+".json"),"utf8"));
          }while(label==="关门"&&prior.name.startsWith("正常-"));
          if(prior.name!==name||prior.status!=="completed"||prior.effort!=="medium"||prior.model!==model)throw Error("旧回执与场合不符");
          console.log("回放",replayed,name);
          return {text:prior.raw};
        }
        return await send(name,r);
      }
      catch(err){failure=true;throw err;}
    }});
    s.enablePairs();return s;
  };
  function report(e,label){
    const facts=storyView(e).facts.filter(f=>f.tag.startsWith("lunch-")).map(f=>f.tag);
    const plans=Object.values(storyView(e).active).filter(c=>c.slot?.actors.length>1)
      .map(c=>({id:c.id,start:new Date(c.slot.start).toISOString(),actors:c.slot.actors,action:c.slot.action,place:c.slot.place}));
    const entries=log(e).map(x=>({at:new Date(x.at).toISOString(),actor:x.actor,kind:x.kind,
      ...x.kind==="turn"?{scene:x.cue.scene,say:x.result?.say,action:x.result?.do.action,error:x.error,ignored:x.ignored}:
        x.kind==="heard"?{action:x.action,booking:x.booking,blocked:x.blocked}:{} }));
    console.log(label,facts,plans);
    return writeFile(join(out,label+".json"),JSON.stringify({facts,plans,entries},null,2),{flag:"wx"});
  }
  const e=config.start(undefined,"aoniwa");
  const talk=process.argv[3]==="talk";
  if(!talk)e.advanceVirtual(at(7,13,5)-e.nowMs);
  const s=open(e,"邀请");
  try{
    if(talk){
      await s.say("喂喂，能听见吗？我是来找你聊天的。");
      await s.say("我也不知道声音怎么传过来的。你要是不方便说我就先安静一会儿。");
      await s.say("那我明天午休再来找你啊，晚安。");
      await s.advance(at(7,13,5)-e.nowMs);
    }
    const lines=talk?["澪","是我，昨天那个","你还想跟千夏一起吃饭吗？要是想的话，等会碰上她就问问明天要不要一起坐呗。"]:
      ["澪","你今天又一个人吃的啊","要不明天问问千夏，要不要一起吃午饭？"];
    await Promise.all(lines.map(line=>s.say(line)));
    if(!failure)await s.advance(at(7,13,28)-e.nowMs);
    if(!failure)await s.advance(at(8,12,38)-e.nowMs);
    await report(e,"邀请");
  }finally{s.close();}
  const base=readManualSave(writeManualSave(e.snapshot()));
  if(!failure&&storyView(e).facts.some(f=>f.tag==="lunch-agreed"))for(const label of ["正常","关门"]){
    const f=config.restore(base),session=open(f,label);
    try{
      if(label==="关门")sendLifeInput(f,{type:"environment",place:"canteen",closed:true});
      await session.advance(at(8,12,49)-f.nowMs);
      await session.advance(at(8,13,10)-f.nowMs);
      if(label==="关门")sendLifeInput(f,{type:"environment",place:"canteen",closed:false});
      await session.advance(at(9,8)-f.nowMs);
      const restored=config.restore(readManualSave(writeManualSave(f.snapshot()))),read=open(restored,label);
      try{
        await report(restored,label);
      }finally{read.close();}
      if(!failure){
        // Later, alone at home. No social request is made for the daylight skip.
        restored.advanceVirtual(at(9,19,30)-restored.nowMs);
        const here=surroundings(view(restored),config.config.life,"lead");
        if(here.site!=="room"||here.public)throw Error("不在公寓独处");
        const alone=open(restored,"独处"+label);
        try{
          await alone.say("前天千夏到底怎么回你的来着？");
          await report(restored,"独处"+label);
        }finally{alone.close();}
      }
    }finally{session.close();}
    if(failure)break;
  }
  if(failure)throw Error("请求未完整完成");
}else if(!process.argv[3]||process.argv[3]==="extra"){
  // The v1.1 reference now includes a printer. Keep two off-example scenes separate.
  const extra=[
    ["熟人临时帮忙","公寓，独自收拾书桌。平时已经能跟这道声音互怼。",["同事今天又拜托我去帮他拿快递。","我在那儿找了十分钟，他才发现发给我的是他工号。"]],
    ["旧书","公寓，独自在桌前整理从书店买回来的小说。已经认得这道声音。",["我刚才在旧书里翻出来一张电影票。","日期正好是十年前的今天。"]]
  ];
  for(const [name,现场,lines] of process.argv[3]==="extra"?extra:cases){
    const recent=[];
    for(const line of lines){
      const data={现场,recent,incoming_messages:[line],candidates:[],提醒键:["chinatsu","rina","shiori"]};
      const reply=await send(name,{system:characterSystem("lead","voice"),prompt:JSON.stringify(data),signal:AbortSignal.timeout(90000),settings:{maxOutput:2048}});
      const turn=turnResult(JSON.parse(reply.text),{scene:"voice",actor:"lead"});
      if(typeof turn.say!=="string")break;
      recent.push({player_claim:line,mind:turn.mind,say:turn.say,mood:turn.mood});
    }
  }
}
