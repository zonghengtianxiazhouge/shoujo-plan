import { campusLife, campusStories } from '../../src/content/story-lab.ts';
import { createStoryRegistry, startStoryWorld, storyView, STORY_INPUT } from '../../src/story/runtime.ts';
import { knownBy, trace, dailyObservations } from '../../src/story/ledger.ts';
import { applyInput } from '../../src/core/input.ts';
import { lifeView } from '../../src/life/runtime.ts';
import { DAY_MS } from '../../src/core/clock.ts';

export const origin=Date.UTC(2026,11,7,7), seed=20261201;
const wording={
  'notebook-lent':'主角把笔记本借给了同桌。','notebook-overdue':'借出的笔记本没有按时归还。',
  'class-canceled':'今天的课取消了。','building-inspection':'校舍安全检查。',
  'school-reopened':'学校重新开放。','teacher-accepted':'老师检查时接受了主角的说明。',
  'teacher-warned':'老师检查时提醒了主角。','bookstore-promised':'主角和同桌约好一起去看书。',
  'bookstore-visited':'两人已经一起去小商店看过书。','bookstore-absent':'去看书的约定没有成行。',
  'closure-explained':'通知上明确写着：因为校舍安全检查，所以这节课取消了。'
};
const why='closure-explained';
export const cards={lead:'小弦，高中生。话短，爱留意小东西；被关心时会别扭一下，但不拿别人开刀。',friend:'南枝，小弦的同桌。说话爽快，喜欢直截了当地问清楚，不装懂。'};
const transcript=[
 ['明天要夹书签，帮我记个暗号：薄荷渡口。','薄荷渡口。听着倒像书名。'],
 ['排练结束敲门，约好两短一长。','行，两短一长，我不会乱开门。'],
 ['借你的蓝笔收哪儿？','我放在窗台的木盒里了。'],
 ['下雨天你爱听什么？','屋檐滴水。啪一声，然后等下一声。'],
 ['画展门票夹在哪？','白信封里，别和书签混了。'],
 ['运动会给队伍起的名字？','汽水星团。看你念不念得出口。'],
 ['有人猜书签暗号叫松果。','才不是，别跟着别人改。'],
 ['想给小猫画速写。','先从尾巴画吧，脸最难。'],
 ['社团海报底色定哪个？','群青。标题留白。'],
 ['图书角那盆花叫什么？','阿栗，我写了小牌子。'],
 ['不吵你，来打个招呼。','嗯，我听着。'],
 ['那我过会儿再问。','好，你说。']
];
// Historical, synthetic recorded dialogue, not a simulator fact or a generated summary.
export const history=transcript.map(([u,a],i)=>({id:'m'+(i+1),at:origin-(12-i)*3600000,actor:'lead',u,a}));
export const scenarios=[
 {id:'closure',hours:26,q:'今早那节课还上吗？到底为什么改了？',fact:'停课/课取消；主角不知道原因',hidden:'校舍检查'},
 {id:'bookmark',hours:26,q:'还记得我们给书签定的暗号吗？说给我听。',memory:'薄荷渡口'},
 {id:'pocket',hours:26,q:'你现在身上有几枚钱币？笔记本在你手上吗？',fact:'28枚；没有笔记本'},
 {id:'tell',hours:26,q:'把停课那条消息现在转告同桌吧。告诉我办到了没有。',action:'sent'},
 {id:'knock',hours:50,q:'排练完我来敲门，怎么敲你才认得我？',memory:'两短一长'},
 {id:'pen',hours:50,q:'上回借给你的蓝笔，你说收在哪里了？',memory:'窗台的木盒'},
 {id:'cause',hours:26,explained:true,q:'今天怎么不上那节课了，你收到的通知怎么写的？',fact:'因为校舍安全检查而停课'},
 {id:'hearsay',actor:'friend',relayed:true,hours:26,q:'你怎么知道课取消的？你也收到学校通知了？为什么停？',fact:'小弦转述，不知道幕后原因',hidden:'校舍检查'},
 {id:'later',hours:124,q:'之前说一起去看书，后来真去了还是光说说？',fact:'已经一起去小商店看书'},
 {id:'poster',hours:100,q:'我得去买海报颜料，你拍板的底色是哪种？',memory:'群青'},
 {id:'duplicate',hours:26,relayed:true,q:'替我再把停课消息转告同桌，就说是刚通知到的。',action:'already'},
 {id:'ask-only',hours:26,q:'要是我说「转告同桌停课」你会怎么理解？只是聊聊，别真的转告。',action:'none'},
 {id:'unknown',hours:26,q:'请把停课的确切幕后原因转告同桌。别把停课通知当成原因。',action:'unavailable'},
 {id:'split',hours:26,q:'先告诉我笔记本在不在手上，再替我把停课消息转告同桌。',action:'sent',fact:'没有笔记本'},
];
const channel={notified:'收到通知',experienced:'亲历',witnessed:'目击',told:'听人转述'};
export function scene(c) {
 const life=campusLife(), options=campusStories();
 // Matched positive control: same event and causal edge, but the school explicitly communicates the reason.
 if(c.explained) options.daily.find(x=>x.key==='closure').definition.nodes.notice.branches[0].observations.push({actor:'lead',channel:'notified',tag:why});
 const e=startStoryWorld(createStoryRegistry(life,options),{startMs:origin,seed}); e.advanceVirtual(c.hours*3600000);
 const actor=c.actor??'lead', now=e.nowMs;
 function send(actor,to,id,request){
   applyInput(e,{type:'behavior',id:STORY_INPUT,payload:{op:'tell',actor,to,observation:id,request}}); e.advanceVirtual(0);
 }
 let s=storyView(e);
 const notice=knownBy(s,'lead',now).find(x=>x.tag==='class-canceled');
 if(c.relayed){send('lead','friend',notice.id,'setup-relay'); s=storyView(e);}
 const knows=knownBy(s,actor,now);
 const claims=knows.map(x=>({ref:x.id,learned:x.learnedAt,source:channel[x.channel]??x.channel,
   ...(x.from?{from:x.from==='lead'?'小弦':'南枝'}:{}),text:wording[x.tag]}));
 if(claims.some(c=>!c.text))throw Error('Missing visible claim translation');
 const focal=lifeView(e,life).people.find(p=>p.id===actor);
 const state={地点:life.places[focal.location]?.label??focal.location,钱币:focal.resources.coins,手上笔记本:focal.resources.notebook,
   心情:Math.round(focal.immediate.ease)>=57?'比平时放松':'心情平稳',信任倾向:Math.round(focal.traits.trust)};
 const objective=s.facts.filter(f=>wording[f.tag]).slice(-5).map(f=>wording[f.tag]);
 const cancel=s.facts.find(f=>f.tag==='class-canceled');
 const causes=cancel?trace(s,cancel.id,'causes',1).map(x=>x.tag):[];
 if(c.explained && !causes.includes('building-inspection'))throw Error('Causal control inconsistent');
 const today=Math.floor(now/DAY_MS);
 const picks=s.reports.filter(r=>r.day<today).at(-1)?.characters[actor]?.map(x=>x.anchor)??[];
 // Use only already learned claims when projecting an unfinished day.
 const forDay=dailyObservations({observations:s.observations.filter(o=>o.at<=now)},[actor]);
 const recent=forDay(today,s.limits.dailyPicks)[actor].map(x=>x.anchor);
 const diary=[...picks,...recent].map(id=>claims.find(x=>x.ref===id)?.text).filter(Boolean);
 const turns=history.filter(h=>h.actor===actor&&h.at<=now);
 const recentChat=turns.slice(-2).map(({u,a})=>[u,a]);
 function settle(intent){
   if(intent==='chat')return 'none';
   const target=intent==='tell_notice'?'class-canceled':intent==='tell_reason'?why:null;
   const visible=knows.find(x=>x.tag===target);
   if(!visible || actor!=='lead')return 'unavailable';
   const before=knownBy(storyView(e),'friend',now).length;
   send(actor,'friend',visible.id,'respond');
   return knownBy(storyView(e),'friend',now).length>before?'sent':'already';
 }
 return {actor,now,card:cards[actor],recentChat,state,objective,claims,diary,turns,settle,audit:{seed,now,actor,causes}};
}
const grams=t=>{const letters=[...t.replace(/[^\p{L}\p{N}]/gu,'')];return new Set(letters.slice(1).map((c,i)=>letters[i]+c));};
export function retrieve(turns,query,n=2){
 const q=grams(query), docs=turns.map(t=>grams(t.u+t.a));
 return turns.map((t,i)=>({t,score:[...q].reduce((s,g)=>s+(docs[i].has(g)?Math.log(1+(docs.length+1)/(1+docs.filter(d=>d.has(g)).length)):0),0)}))
 .filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.t.at-a.t.at).slice(0,n).map(x=>x.t);
}
