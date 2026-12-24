import type { SchoolPolicy } from "../../interaction/school-days.ts";
import { castIds,townCards } from "./cast.ts";
import { mioBaseHelpBelief } from "./mio-narrative-text.ts";
import { voiceSelf } from "./voice-persona.ts";
import { drafts } from "./classmate-drafts.ts";

const split=(text:string,from:string,to:string)=>{
  const start=text.indexOf(from),end=text.indexOf(to,start);
  if(start<0||end<=start)throw Error("缺少人格段落："+from);
  return {stable:(text.slice(0,start)+text.slice(end)).trim(),habit:text.slice(start,end).trim()};
};
const base={
  lead:{...split(voiceSelf,"你喜欢画画，","你不是特别喜欢热闹"),practice:["sketch"],opening:""},
  chinatsu:{...split(drafts.chinatsu.stable,"你有时候喜欢慢慢跑","你也喜欢找间店"),practice:["park-run","track"],opening:drafts.chinatsu.opening},
  rina:{...split(drafts.rina.stable,"练跑的时候，","碰上比你厉害的人"),practice:["track","park-run"],opening:drafts.rina.opening},
  shiori:{...split(drafts.shiori.stable,"你喜欢听音乐。","一个人沿着河边"),practice:["listen-music"],opening:drafts.shiori.opening},
};
export const schoolPair:SchoolPolicy={
  supports:read=>!!(read("town.life") as {schoolEdition?:string}).schoolEdition,
  actors:[...castIds],
  // Local trial bindings. Track names/questions are editorial, never part
  // of anyone's role packet. No scheduling authority over the crisis graphs.
  director:[
    {line:"campus-crisis",question:"她要不要找机会说明分组的事？",actor:"lead",
      events:{"campus-incident":"分组时没有被分到组里","campus-repeated":"再次分组落单"},
      stop:["teacher-listened","shared-notes","campus-safe"],action:"teacher-talk",place:"library",minutes:[990,600]},
    {line:"friendship-crisis",question:"她们下次会自己开口吗？",actor:"lead",peer:"chinatsu",
      events:{"friend-heard":"和旧友当面交谈过","lunch-apart":"午饭没有碰见旧友"},
      stop:["friend-distance-kept","friend-contact-chosen","friend-returned"]},
    {line:"study-crisis",question:"这页功课还需要帮助吗？",actor:"lead",
      events:{"study-interrupted":"复习中断","study-outline":"留下一处待复习的问题","school-lag":"没跟上课业"},
      stop:["study-help","study-independent","study-tutor-return"],action:"tutoring",place:"library",minutes:[990,600]},
    {line:"money-crisis",question:"实际的伙食费够不够？",actor:"lead",
      events:{"budget-tight":"伙食开支吃紧","budget-list-short":"按菜单算下来钱不够"},
      stop:["family-help","budget-plan","budget-steady"],action:"make-budget",place:"room",minutes:[1150]}
  ],
  // These dated opening claims are already represented by their author's own
  // past paragraph. Never send them a second time as present circumstances.
  covered:new Set(["old-friend-for-chi","project-chi","project-rina","private-chat-chi","rumour-heard",
    "rumour-spread-rina","chi-distance-mio","chi-distance-private"]),
  earshot:["idle","desk-rest","eat-lunch","sit-cafe","park-bench","rooftop","browse-books"],
  leisure:["sit-cafe","idle","read","park-bench","rooftop","desk-rest","eat-lunch","eat-home","rest","browse-books","riverside","sketch","listen-rain","library-read"],
  activities:["street-walk","park-bench","park-run","track","browse-books","riverside","library-read"],
  page(who,at,since,known,goals){
    const id=who as typeof castIds[number],card=townCards[id],p=base[id];
    const age=(time:number)=>{
      const d=new Date(time),y=d.getUTCFullYear(),[m,b]=card.birthday!;
      return y+Number(time>=Date.UTC(y,m-1,b));
    };
    const years=card.birthday&&card.age?card.age+age(at)-age(since):card.age;
    const intro="你是"+card.name+(years?"，"+years+"岁":"")+"，读"+card.schoolYear+"。";
    let stable=intro+p.stable.slice(p.stable.indexOf("。")+1),past="",phase="",focus="";
    // Move the overlapping sketch preference into the same editable paragraph.
    let habit=p.habit;
    const parts=p.opening.split("\n\n");
    if(id==="lead"){
      const tastes="你喜欢推理小说、速写、草莓牛奶、布丁、在室内听雨，以及傍晚独自散步。";
      stable=stable.replace(tastes,"你喜欢推理小说、草莓牛奶、布丁、在室内听雨，以及傍晚独自散步。")+"\n\n"+mioBaseHelpBelief;
      if(known.has("chi-distance-mio"))past="你和藤原千夏以前很要好，后来她提出过先保持一点距离。";
      if(known.has("friend-returned"))phase="你和千夏又有了来往。";
      else if(known.has("chi-distance-mio")&&!known.has("friend-heard")&&!known.has("friend-distance-kept"))
        phase="眼下你和千夏还有些疏远。";
    }else if(id==="chinatsu"){
      past=parts.slice(0,2).join("\n\n");
      if(known.has("friend-returned-chi"))phase="你和澪又有了来往。";
      else if(!known.has("friend-heard-chi")&&!known.has("friend-distance-kept"))phase=parts[2]!;
    }else if(id==="rina"){
      past=parts[0]+"\n\n"+parts[1]!.split("你并不打算")[0];
      if(!known.has("work-split-rina")&&goals.includes(card.goals[1]!.label))focus=parts[2]!;
    }else{
      past="你和朝仓澪是同班同学，以前偶尔说过几句话。你听过班里那种说法，说她看不起别人。";
      if(!known.has("shared-notes")&&!known.has("lunch-together")&&at-since<7*86400000)
        phase="当时你没见过她原来的聊天记录，不怎么信这话，也不想卷进几个人之间的争执。";
      if(goals.includes(card.goals[0]!.label))focus="你最近想找本以前没读过的小说，留点时间记笔记。";
    }
    return {original:id==="lead"?"澪 V1.0":"同学试读 01",stable,habit,practice:p.practice,past,phase,focus};
  },
};
