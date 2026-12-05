import type { LifeConfig } from "../../life/types.ts";
import type { LocalLifePolicy } from "../../r3/local-life.ts";
import type { SocialPolicy } from "../../r3/local-social.ts";
import { localRevisionTags } from "../../story/runtime.ts";

// Adapt the program-owned concern weights from #59. A tag is read only from
// that person's actual observation; labels are not world facts or mindset.
export const townAutonomy:LocalLifePolicy={
  concerns:{
    "chi-distance-mio":{label:"曾经的朋友提议保持距离",priority:64,motive:"repair",peer:"chinatsu"},
    "chi-distance-private":{label:"自己提议先拉开距离",priority:57,motive:"repair",peer:"lead"},
    "opening-exclusion":{label:"吃饭和分组时被避开",priority:47,motive:"connect"},
    "campus-incident":{label:"分组时又被排斥",priority:64,motive:"connect"},
    "opening-grades":{label:"最近功课落下了",priority:48,motive:"study"},
    "school-lag":{label:"课和作业没有跟上",priority:52,motive:"study"},
    "project-chi":{label:"课上被问到小组分工",priority:37,motive:"study"},
    "project-rina":{label:"自己的分工没有交齐",priority:47,motive:"study"},
    "project-overload":{label:"自己承担了额外的作业",priority:45,motive:"study"},
    "opening-budget":{label:"得先留够伙食费用",priority:48,motive:"economize"},
    "budget-tight":{label:"手头开支吃紧",priority:57,motive:"economize"},
    "teacher-notice":{label:"收到临时停课通知",priority:35,motive:"explore"},
  },
  resolves:{"friend-heard":"repair","studies-steady":"study","budget-steady":"economize","campus-safe":"connect"},
  rest:"rest",study:"homework",seekHelp:"tutoring",
  interests:["hobby","sketch","detective","fitness","stroll","music","screen"],
};

export const townSocial:SocialPolicy={
  venues:["street","school","classroom","canteen","library","field","rooftop","commerce","bookstore","cafe","leisure","park","river"],
  chat:"r3-chat",browse:"r3-browse",bookstore:"bookstore",publicBooks:["library","bookstore"],
  reading:["library-read","read","browse-books","shared-reading"],
};
export const townSocialRevisionWords:Readonly<Record<string,string>>={
  [localRevisionTags.revision]:"当面提出了新的约定条件，原约还没有改",
  [localRevisionTags.revisionYes]:"同意新条件，还要确认能不能排成",
  [localRevisionTags.revisionNo]:"没有同意改变原来的约定",
  [localRevisionTags.revisionFailed]:"新时段没能排成，原约没有改",
  [localRevisionTags.revised]:"原约已换成双方同意的新安排",
};

export function addTownSocialActivities(life:LifeConfig) {
  const shared={minutes:12,channels:["body","speech"],tags:["awake"],interrupt:{minMinutes:6,commitment:12}};
  life.actions[townSocial.chat]={...shared,label:"和同学闲聊一会儿"};
  life.actions[townSocial.browse]={...shared,label:"结伴逛书店",minutes:22,place:townSocial.bookstore,exact:true,facility:"shelves"};
}
