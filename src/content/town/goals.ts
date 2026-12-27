import type { PersonalGoal, PersonalRules, PracticeRule } from "../../life/goals.ts";
import { castIds, townCards } from "./cast.ts";

function goal(key: string, label: string, trait: string, actions: string[], daysNeeded: number, deadlineDays: number,
  extra: Partial<Pick<PersonalGoal,"reserve"|"whenShort"|"prepare"|"claims">> = {}): PersonalGoal {
  return {key,label,trait,actions,daysNeeded,deadlineDays,...extra};
}
const practice = (key: string, label: string, actions: string[], interest?: string): PracticeRule =>
  ({key,label,actions,...(interest ? {interest} : {})});

const plans: Record<(typeof castIds)[number], Omit<PersonalRules,"opening"|"traitLabels">> = {
  lead: {
    goals: [
      goal("sketch-pages","给平常的日子画两页速写","sketch",["sketch"],2,6),
      goal("home-meals","给自己做几顿热饭","budget",["cook","cook-fresh"],3,7,{whenShort:true,prepare:["staples"],claims:["opening-budget","budget-tight","budget-plan"]}),
      goal("book-notes","隔几天再接着读那本书","detective",["read","library-read"],2,5,{claims:["shared-notes","real-book-gift"]}),
    ],
    practices:[practice("sketching","有空会拿起速写本",["sketch"],"sketch"),practice("home-cooking","常给自己做饭",["cook","cook-fresh"]),
      practice("reading","会留些时间读书",["read","library-read"],"detective"),
      practice("meal-budget","会核对一周的伙食开支",["make-budget"],"budget")],
  },
  chinatsu: {
    goals:[
      goal("park-laps","去公园跑几次，找找自己的节奏","fitness",["park-run","track"],3,7),
      goal("cafe-break","挑个下午慢慢喝杯东西","dessert",["sit-cafe"],1,7,{reserve:115,prepare:["buy-coffee"]}),
      goal("packed-lunch","备两次能带出门的饭","responsible",["cook","cook-fresh"],2,6,{whenShort:true,prepare:["staples"]}),
    ],
    practices:[practice("running","放学后会去跑几圈",["park-run","track"],"fitness"),practice("cafe","会给自己留一段咖啡时间",["sit-cafe"],"dessert"),
      practice("cooking","开始常备自己做的饭",["cook","cook-fresh"])],
  },
  rina: {
    goals:[
      goal("rehearse","把自己的练习分到几天做","fitness",["track","park-run"],3,7),
      goal("screening","给想看的片子留出一晚","screen",["movie"],1,8,{reserve:120,prepare:["buy-ticket"]}),
      goal("project-notes","分两天理好手头的作业","responsible",["homework","team-project","library-study"],2,6,{claims:["project-rina"]}),
    ],
    practices:[practice("training","习惯分几天练跑步",["track","park-run"],"fitness"),practice("cinema","会上心留出看电影的时间",["movie"],"screen"),
      practice("notes","会把功课拆开整理",["homework","team-project","library-study"])],
  },
  shiori: {
    goals:[
      goal("reading-corner","找几段安静的时间记阅读笔记","detective",["library-read","read","shared-reading"],3,7,{claims:["shared-notes"]}),
      goal("headphones","留两个晚上听喜欢的音乐","music",["listen-music"],2,6),
      goal("river-path","沿着河岸分两次走走","stroll",["riverside","street-walk"],2,5),
    ],
    practices:[practice("reading","会慢慢记下读书时想到的事",["read","library-read","shared-reading"],"detective"),
      practice("listening","在家常留一会儿听音乐",["listen-music"],"music"),practice("walking","傍晚会出门走一段",["riverside","street-walk"],"stroll")],
  },
};
export const townPersonalRules = Object.fromEntries(castIds.map(actor => [actor,{
  opening:townCards[actor].goals,traitLabels:Object.fromEntries(townCards[actor].tendencies.map(t => [t.key,t.label])),...plans[actor],
}]));
