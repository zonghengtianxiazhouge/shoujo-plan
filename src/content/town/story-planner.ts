import type { LifeConfig } from "../../life/types.ts";
import type { Score } from "../../story/types.ts";
import type { PlannerActivity, StoryPlanner } from "../../interaction/story-planner.ts";

const consent = (actor:string, trait:string, base:number, threshold = 15, other?:string): Score =>
  ({actor,trait,base,threshold,weight:.65,...(other ? {other,relationWeight:.3} : {})});

/** Ordinary-world opportunities. Action costs, schedules and venue access come from town life. */
export function townStoryPlanner(life: LifeConfig): StoryPlanner {
  const activity = (action:string, place:string, details:string, ...scores:Score[]): PlannerActivity => {
    const a = life.actions[action]!;
    return {action,place,scores,label:a.label,minutes:a.minutes,details};
  };
  return {
    limits:{nodes:6,horizonMinutes:3*1440,factSlots:6,causes:3,planSlots:4,postponeMinutes:720},
    activities:{
      reading:activity("library-read","library","澪，学校图书馆 475–1050 分钟开放。",consent("lead","detective",20)),
      shelf:activity("shop-display","bookstore","诗织，书店 570–1200，有店员才能帮忙。",consent("shiori","detective",9)),
      park:activity("park-run","park","千夏，公园 360–1320 开放。",consent("chinatsu","fitness",9)),
      budget:activity("make-budget","room","澪，在自己的书桌前比较伙食开支。",consent("lead","budget",15)),
      cook:activity("cook","room","澪，需要厨具和一份基础食材，做成一份饭。",consent("lead","responsible",15)),
      groceries:activity("staples","supermarket","澪，超市 510–1290，真实库存与售价。",consent("lead","budget",15)),
      project:activity("team-project","library","莉奈，学校图书馆 475–1050。",consent("rina","responsible",12)),
      "book-mates":activity("shared-reading","library","诗织约澪交换阅读笔记，二人都须愿意；图书馆 475–1050。",
        consent("shiori","detective",15,15,"lead"),consent("lead","sincere",-23,15,"shiori")),
      tutoring:activity("tutoring","library","澪，班主任须在馆：平日 970–1050，周六 570–690。",consent("lead","responsible",12)),
      riverside:activity("riverside","river","诗织，河岸 360–1350 开放。",consent("shiori","stroll",16)),
    },
    conditions:{
      "library-open":{label:"学校图书馆实际开门，可等待营业或解除封闭。",query:{type:"open",place:"library"}},
      "low-budget":{label:"澪可用生活费降至 60 元或以下。",query:{type:"resource",actor:"lead",key:"cny",op:"lte",value:60}},
      "has-ingredients":{label:"澪有至少一份未预留的基础食材。",query:{type:"resource",actor:"lead",key:"raw-basic",op:"gte",value:1}},
      "clear-park":{label:"公园天气晴朗。",query:{type:"weather",place:"park",value:"clear"}},
      "heard-exam":{label:"澪实际收到过测验通知。",query:{type:"known",actor:"lead",tag:"exam-notice"}},
    },
    encounters:{
      "reading-focus":{label:"澪在学校图书馆读到一道书谜，按知识检定能否理清线索。",place:"library",
        check:{actor:"lead",attribute:"knowledge",base:.18,weight:.65},pass:"在图书馆读到一道书谜，试着理清了线索",fail:"在图书馆读到一道书谜，有一处线索还想不通"},
      "project-question":{label:"莉奈在教室遇到一道小组分工问题，按知识检定能否马上说明。",place:"classroom",
        check:{actor:"rina",attribute:"knowledge",base:.2,weight:.6},pass:"在教室想清了一个小组分工问题",fail:"在教室被一个分工问题难住，打算回头再看"},
    },
    effects:{
      "notes-rapport":{label:"如约交换笔记后，两人对彼此多一点好感。",after:["book-mates"],
        changes:[{type:"relation",actor:"shiori",other:"lead",delta:1},{type:"relation",actor:"lead",other:"shiori",delta:1}]},
      "budget-relief":{label:"实际整理完伙食预算后，澪稍微安心。",after:["budget"],changes:[{type:"mood",actor:"lead",key:"ease",delta:2}]},
    },
  };
}
