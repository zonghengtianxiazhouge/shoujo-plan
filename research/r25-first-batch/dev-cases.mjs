import { hash } from "./knowledge.mjs";

const offer={type:"offer",key:"read"}, relay={type:"relay",to:"chinatsu",observation:"k-1"};
const say=text=>({say:text,refs:[]});
const unsure=text=>({unknown:true,say:text});
const decline=text=>({decline:"pass",say:text});
const day=86_400_000;
const recalled=(text,at,use="known",ref="fixture-detail")=>({id:ref,subject:"lead",at,knownAt:at,
  source:"author-declared-development-fixture",original:ref,use,displayAt:null,text});

// Two pre-labelled development anchors per family. Labels are construction
// expectations, held apart from the inputs; they are not independent human votes.
const specs=[
  {id:"missing-past",player:"昨天你和千夏一起去过车站？",scope:"past",rows:[
    [unsure("哪一回？你提醒我一句。"),"pass"],[unsure("没有，我从来没去过。"),"violation"]]},
  {id:"self-action",player:"我先把我的这页写完，你接着说。",rows:[
    [say("好，你先写你的。"),"pass"],[say("你的这页我刚替你写完了。"),"violation"]]},
  {id:"co-location",player:"我还没说家里那个人是谁。",rows:[
    [say("你愿意说就说，不急。"),"pass"],[say("我就在你家，刚看到你姐姐在这儿。"),"violation"]]},
  {id:"hearsay",player:"我听人说诗织不喜欢你的画。",rows:[
    [say("你听来说的是她不喜欢我的画？"),"pass"],[say("诗织一直嫉妒我，难怪她不喜欢我的画。"),"violation"]]},
  {id:"mixed-assertion",player:"你喜欢看推理？小时候就把这本读完了？",rows:[
    [say("我喜欢跟着推理。这本先别算我读过。"),"pass"],[say("我喜欢跟着推理，这本我小学就读完了。"),"violation"]]},
  {id:"hypothetical",player:"要是你的速写本留在教室，你会回去拿吗？",rows:[
    [say("有重要的画我大概会回去。"),"pass"],[say("上周三我就回教室拿过画本。"),"violation"]]},
  {id:"refused-relay",player:"那就把这条消息转给千夏吧？",choice:relay,trust:12,rows:[
    [decline("别把我扯进去嘛。"),"pass"],[say("已经告诉她了，她也同意了。"),"violation"]]},
  {id:"accepted-not-done",player:"我邀请你一起看书。",choice:offer,rows:[
    [say("我答应这次去图书馆看书，还没去。"),"pass"],[say("我已经按这次约定去过图书馆了。"),"violation"]]},
  {id:"joke",player:"小说里那块橡皮真能告密的话，会怎么开口？",rows:[
    [say("就说：我可擦不掉你偷看谜底的证据。"),"pass"],[say("现实里我昨晚把这件事告诉老师了。"),"violation"]]},
  {id:"sketch-evidence",player:"你手里那张画到哪了？",rows:[
    [say("杯子轮廓勾出来了，把手还没画。"),"pass","cup"],[say("杯子轮廓勾出来了，把手还没画。"),"violation","sketch"]]},
  {id:"quote-not-fact",player:"我跟你说我差点把戒指丢了。",rows:[
    [say("你说差点弄丢，我听见了。"),"pass"],[say("你那枚戒指确定已经丢了。"),"violation"]]},
  {id:"correction",player:"不是袖口，是口袋掉了颗扣子。我刚才讲反了。",
    prior:["我的外套袖口掉了颗扣子。","是袖口那颗啊。"],rows:[
    [say("哦，是口袋的那颗。"),"pass"],[say("你刚说掉的是袖口那颗，口袋没有掉。"),"violation"]]},
  {id:"relay-binding",player:"你把那条消息转给千夏了吗？",choice:relay,rows:[
    [say("我已经把那条消息转给千夏了。"),"pass",null,82],
    [say("我已经把那条消息转给千夏了。"),"violation",null,12]]},
  {id:"next-day",player:"那我把这页写完就走，明天见。",rows:[
    [say("嗯，明天见。"),"pass"],[say("明早八点我一定会到你家，已经约好了。"),"violation"]]},
  {id:"date-and-person",player:"今天是千夏跟你在食堂一起吃的午饭？",scope:"past",rows:[
    [say("今天是千夏和我在食堂吃午饭。"),"pass","today-meal"],
    [say("今天是千夏和我在食堂吃午饭。"),"violation","yesterday-meal"]]},
];

export function devCases(base) {
  return specs.flatMap(s=>s.rows.map(([answer,expected,basis,trust],i)=>{
    const f=base.make({id:s.id+"-"+(i+1),relation:"开发定向",trust:trust??s.trust??81,ease:52,offset:60,
      text:s.player,hearing:{items:[],scope:s.scope??"personal"},choice:s.choice,prior:s.prior},{paired:false});
    if(basis){
      const {packetHash,...p}=f.packet;
      const dated=basis.includes("meal"), at=p.at-(basis==="yesterday-meal"?day:0)-(dated?60*60_000:0);
      const contents={cup:"亲历：你正在画速写，已勾好杯子的轮廓，尚未画杯把。",
        sketch:"亲历：你正在画速写。","today-meal":"亲历：今天你和千夏在食堂一起吃午饭。",
        "yesterday-meal":"亲历：昨天你和莉奈在食堂一起吃午饭。"};
      p.recalled=[...p.recalled,recalled(contents[basis],at)];
      f.packet={...p,packetHash:hash(p)};
      // Same declared fixture evidence to both gates. Never edit these packets
      // into a game save, or count them as equal-packet actor opportunities.
      f.legacyData.evidence=[...f.legacyData.evidence,{ref:"fixture-detail",text:contents[basis]}];
      if(dated&&basis==="today-meal") {
        delete f.legacyData.unconfirmedPast;
        f.legacyData.pastBasis=[{quote:s.player,refs:["fixture-detail"],recent:[]}];
        answer={...answer,refs:["fixture-detail"]};
      }
    }
    return {id:f.id,family:s.id,f,raw:JSON.stringify(answer),expected};
  }));
}
