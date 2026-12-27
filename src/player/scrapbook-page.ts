import type { PlayerRuntime } from "./runtime.ts";
import { appointments, bookmark, promises, type Clipping, type Leaf } from "./scrapbook.ts";
import { conversationSticker, playLabel, print, readingPrint } from "./album.ts";
import { dateLabel, dayLabel, element, pageSection, timeLabel } from "./reading-elements.ts";
import { paperDetail } from "./episode-paper.ts";
import { icon } from "./icons.ts";
import { placePrints } from "./wind-stills.ts";
import { postcard, stampDate } from "./folio-elements.ts";

type Ask=(point:{id:string;line:string})=>void;
type View="subject"|"day";
const button=(text:string,act:()=>void,style="")=>{
  const b=element("button",style,text);b.type="button";b.onclick=act;return b;
};
const compact=(day:string)=>day.slice(5).replace("-",".");
const fullDate=(day:string)=>day.slice(0,4)+"年"+dateLabel(day);
const weekday=(day:string)=>"星期"+"日一二三四五六"[new Date(day+"T00:00:00Z").getUTCDay()];
const important=(l:Leaf)=>l.items.some(i=>!i.quiet);
function span(item:Clipping){
  const {began,at}=item;
  if(began===undefined)return timeLabel(at);
  const prefix=dayLabel(began)===dayLabel(at)?"":dayLabel(began)+" ";
  return prefix+timeLabel(began)+" – "+timeLabel(at);
}
function featured(l:Leaf){
  const pick=(fn:(i:Clipping)=>boolean)=>l.items.filter(fn).at(-1);
  // A revisit carries the actual conversation, not a narrator line. It
  // still deserves the cover ahead of a quiet errand on that same day.
  return l.items.find(i=>i.heard)??pick(i=>!!i.art)??pick(i=>!!i.note?.myLine)??pick(i=>!!i.paper&&typeof i.paper==="string")??pick(i=>!!i.gift||i.opportunityAt!==undefined)
    ??pick(i=>!i.quiet&&!!(i.line||i.revisit))??pick(i=>!!i.line)??l.items.at(-1)!;
}

export function createScrapbook(world:PlayerRuntime,play:(item:Clipping)=>void,ask:Ask,hasDraft:()=>boolean,openDay:(day:string)=>void,wind=false){
  const node=pageSection("scrapbook"),map=postcard(),spread=element("div","scrap-spread");
  node.setAttribute("aria-label","我的手账");
  const left=element("section","scrap-index"),index=element("header"),picker=element("label","scrap-picker");
  const subject=button("按事情",()=>switchTo("subject")),day=button("按日子",()=>switchTo("day"));
  const group=element("select"),quick=element("select","scrap-quick"),list=element("nav","scrap-timeline");
  const visual=element("div","scrap-visual");
  const prints=wind?placePrints():undefined;
  const marks=element("section","scrap-marks"),choices=element("div");
  marks.id="scrap-marks";marks.popover="auto";marks.setAttribute("aria-label","说好的事");
  const openMarks=button("说好的事",()=>marks.showPopover(),"scrap-ribbons");
  openMarks.setAttribute("aria-haspopup","true");openMarks.setAttribute("aria-controls",marks.id);
  marks.ontoggle=()=>openMarks.setAttribute("aria-expanded",String(marks.matches(":popover-open")));
  const cap=element("header"),marksTitle=element("h3"),calendar=element("section","scrap-dates");
  cap.append(marksTitle,button("收起",()=>marks.hidePopover()));
  const pocket=element("section","scrap-marks scrap-pocket"),gifts=element("div");
  pocket.id="scrap-gifts";pocket.popover="auto";pocket.setAttribute("aria-label","留给澪的");
  const openGifts=button("留给澪的",()=>showGifts(),"scrap-gifts");
  openGifts.setAttribute("aria-haspopup","true");openGifts.setAttribute("aria-controls",pocket.id);
  pocket.ontoggle=()=>openGifts.setAttribute("aria-expanded",String(pocket.matches(":popover-open")));
  const head=element("header");
  head.append(element("h3","","留给澪的"),button("收起",()=>pocket.hidePopover()));
  pocket.append(head,gifts);
  marks.append(cap,calendar,choices);index.append(subject,day,openMarks,openGifts);
  picker.append(group);
  const dayStamp=element("div","scrap-dateline"),numerals=element("strong","folio-date"),caption=element("p","scrap-caption");
  const seeDay=()=>{if(current)openDay(current.day);};
  const dateLink=button("",seeDay,"scrap-open-day"),shortDate=button("",seeDay,"scrap-open-day compact-day");
  dateLink.append(numerals);
  dayStamp.append(dateLink,index);
  left.append(dayStamp,picker,visual,caption,list,quick);
  let all=wind;
  const allButton=button("全部",()=>switchTo("subject",true));
  if(wind){
    index.prepend(allButton);
    left.prepend(element("h2","wind-heading","我的手账"));
    list.classList.add("wind-list");
  }
  const binding=element("div","scrap-binding");
  binding.setAttribute("aria-hidden","true");
  for(let i=0;i<10;i++)binding.append(element("i"));
  const right=element("section","scrap-page"),heading=element("header"),title=element("h2"),stamp=element("span","scrap-moment");
  const body=element("div","scrap-writing"),footer=element("footer");
  const prev=button("上一篇",()=>choose(sequence[position-1])),next=button("下一篇",()=>choose(sequence[position+1]));
  const count=element("span");
  count.setAttribute("aria-live","polite");
  footer.className="folio-pager";
  heading.append(title,shortDate,stamp);footer.append(prev,next,count);right.append(heading,body);
  if(wind){
    right.prepend(visual);
    const see=button("这一天的档案",seeDay,"wind-open-day");
    see.insertAdjacentHTML("afterbegin",icon("history"));
    right.append(see);
  }
  spread.append(left,binding,right);node.append(spread,marks,pocket);
  const blank=element("section","scrap-blank");
  blank.innerHTML=icon("memory");
  blank.append(element("h2","","我的手账"),element("p","","等澪遇到点什么，就从这里记起。"));
  node.append(blank);
  let book:Leaf[]|undefined,current:Leaf|undefined,mode:View="subject",sequence:Leaf[]=[],position=0;
  let key="",signature="",target="";
  const indexed=new Map<string,Leaf[]>(),byKey=new Map<string,Leaf>();
  function choose(leaf?:Leaf,point=""){
    if(!leaf)return;
    key=leaf.key;target=point;draw(true);
  }
  function turnBack(past:NonNullable<Clipping["past"]>){
    const leaf=byKey.get(past.leaf);
    if(!leaf)return;
    choose(leaf,past.id);
    if(past.exchange===undefined)return;
    // The first exchange of a revisit is already unfolded. Index both
    // kinds in reading order, not by a timestamp several replies can share.
    const entry=body.children[leaf.items.findIndex(i=>i.id===past.id)];
    const pair=entry?.querySelectorAll<HTMLElement>(".scrap-voice, .scrap-talk > blockquote")[past.exchange];
    if(!pair)return;
    const history=pair.closest("details");
    if(history)history.open=true;
    pair.tabIndex=-1;
    pair.focus({preventScroll:true});
    pair.scrollIntoView({block:"center"});
  }
  function switchTo(view:View,showAll=false){
    if(view===mode&&all===showAll)return;
    mode=view;all=showAll;signature="";indexBook();draw();
  }
  function indexBook(){
    indexed.clear();byKey.clear();
    for(const l of book??[]){
      const value=l[mode];
      if(!indexed.has(value))indexed.set(value,[]);
      indexed.get(value)!.push(l);
      byKey.set(l.key,l);
    }
    const byDay=mode==="day";
    allButton.setAttribute("aria-pressed",String(all));picker.hidden=all;
    subject.setAttribute("aria-pressed",String(!all&&!byDay));day.setAttribute("aria-pressed",String(byDay));
    const name=byDay?"选择日子":"选择事情";
    group.setAttribute("aria-label",name);picker.title=name;
    const entries=[...indexed].sort((a,b)=>b[1].at(-1)!.items.at(-1)!.at-a[1].at(-1)!.items.at(-1)!.at);
    group.replaceChildren();
    const everyday=element("optgroup");
    everyday.label="日常小事";
    for(const [value,leaves] of entries){
      const destination=byDay||leaves.some(important)?group:everyday;
      destination.append(new Option(byDay?fullDate(value):value,value));
    }
    if(everyday.childElementCount)group.append(everyday);
    list.setAttribute("aria-label",all?"手账目录":byDay?"这一天的事情":"这件事的前后");
    quick.setAttribute("aria-label",byDay?"翻到哪件事":"翻到哪一天");
  }
  group.onchange=()=>choose(indexed.get(group.value)?.at(-1));
  quick.onchange=()=>choose(byKey.get(quick.value));

  function indexMarks(){
    const items=promises(book??[]),dates=appointments(book??[]);
    openMarks.hidden=!items.length&&!dates.length;
    const name=items.length?"说好的事":"澪的安排";
    marks.setAttribute("aria-label",name);
    openMarks.textContent=marksTitle.textContent=name;
    calendar.hidden=!dates.length;
    calendar.replaceChildren();
    if(dates.length&&items.length)calendar.append(element("h4","","澪的安排"));
    for(const {leaf,item,date} of dates){
      const row=element("article"),now=item.appointment==="now";
      const day=new Date(date.start).toISOString().slice(0,10);
      const label=date.who?"和"+date.who+date.what.replace(/^一起/,""):date.what;
      const entry=button("",()=>{marks.hidePopover();choose(leaf,item.id);},"scrap-date");
      const clock=element("span","scrap-date-clock");
      clock.append(element("span","",dayLabel(date.start)+"　"+weekday(day)));
      if(date.was){
        const before=element("s","",timeLabel(date.was));
        before.setAttribute("aria-label","原先 "+dayLabel(date.was)+" "+timeLabel(date.was)+"，改到");
        clock.append(before);
      }
      clock.append(element("time","",timeLabel(date.start)));
      const action=element("span","scrap-date-action");
      action.append(element("strong","",label),element("span","",date.where+"　↗"));
      entry.append(clock,action);row.append(entry);
      if(now&&item.point){
        const point={id:item.point,line:timeLabel(date.start)+"　"+label};
        const visit=button("",()=>{marks.hidePopover();ask(point);},"scrap-date-now");
        visit.append(element("span","","这会儿"),element("span","",hasDraft()?"接着写":"问问她"));
        row.append(visit);
      }
      calendar.append(row);
    }
    if(dates.length&&items.length)calendar.append(element("h4","","我留下的话"));
    choices.replaceChildren(...items.map(({leaf,ribbon:r})=>{
      const dest=r.next,heading=element("span","scrap-mark-head");
      heading.append(element("time","",dayLabel(r.at)),element("strong","",leaf.subject),element("em","",r.kind));
      const link=button("",()=>{
        marks.hidePopover();
        const id=dest?.id??r.id;
        choose(dest?byKey.get(dest.leaf):leaf,id);
        const entry=[...body.querySelectorAll<HTMLElement>(".scrap-entry")].find(n=>n.dataset.entry===id);
        if(!dest&&!r.memo){
          const talk=entry?.querySelector<HTMLDetailsElement>(".scrap-talk");
          if(talk)talk.open=true;
        }
        entry?.focus({preventScroll:true});
      });
      const words=element("span","scrap-mark-words",r.memo?"「"+r.memo+"」":r.words);
      link.append(heading,words,element("span","scrap-mark-go",dest?
        dayLabel(dest.at)+"　"+dest.title+"　↗":"翻到那一页　↗"));
      return link;
    }));
  }

  // A gift can be looked up immediately. A wish first gets a place
  // here when a decision is visible, not on submission of a private plan.
  const pocketLinks=new Map<string,HTMLButtonElement>();
  function indexGifts(){
    const papers=[
      ...world.parcels().map(({at,item,quantity,uses,later})=>({at,title:item+(quantity>1?" × "+quantity:""),steps:uses,later,retries:undefined,offer:false})),
      ...world.opportunities().map(o=>({...o,offer:true})),
    ];
    const updated=(p:typeof papers[number])=>Math.max(p.steps.at(-1)?.at??p.at,
      p.retries?.at(-1)?.steps.at(-1)?.at??p.at,p.later?.at(-1)?.at??p.at);
    papers.reverse().sort((a,b)=>updated(b)-updated(a));
    openGifts.hidden=!papers.length;
    pocketLinks.clear();
    const date=(at:number)=>new Date(at).toISOString().slice(0,10).replaceAll("-",".");
    gifts.replaceChildren(...papers.map(({title,at,steps,retries,later,offer})=>{
      const slip=element("section","scrap-parcel"),top=element("div");
      const stamp=date(at)+"　"+timeLabel(at);
      const name=element("strong","",title);
      if(offer)name.prepend(element("span","scrap-chance-label","机会"));
      top.append(name,element("time","",stamp));
      slip.append(top);
      const short=(time:number)=>date(time).slice(0,4)===stamp.slice(0,4)?dayLabel(time):date(time);
      const linkTo=(step:typeof steps[number])=>{
        const link=button("",()=>{pocket.hidePopover();choose(byKey.get(step.leaf),step.id);},"scrap-gift-link");
        const day=date(step.at),when=day.slice(0,4)===stamp.slice(0,4)?day.slice(5):day;
        const time=element("time","",when+" "+timeLabel(step.at));
        const paper=byKey.get(step.leaf)?.items.find(i=>i.id===step.id)?.paper;
        const body=element("span","",step.title);
        if(paper&&typeof paper!=="string"){
          // The moment she set time aside and the time she chose are
          // different. Only quote the slip that existed on that page.
          const what=paper.was!==undefined?"改到 ":paper.who?"约在 ":"留了时间　";
          body.textContent=what+short(paper.start)+" "+timeLabel(paper.start);
          body.append(element("small","",paper.where+(paper.who?" · "+paper.who:"")));
        }
        link.append(time,body);
        pocketLinks.set(step.id,link);
        return link;
      };
      slip.append(...steps.map(linkTo));
      for(const attempt of retries??[]){
        slip.append(element("p","scrap-retry-words",short(attempt.at)+"　我说：「"+attempt.words+"」"),
          ...attempt.steps.map(linkTo));
      }
      if(later)slip.append(element("p","scrap-postscript","后来"),...later.map(linkTo));
      return slip;
    }));
    if(papers.length&&!papers.some(p=>p.steps.length))gifts.append(element("p","","有了下文，再记在这里。"));
  }
  function showGifts(point?:string){
    if(openGifts.hidden)return;
    pocket.showPopover();pocket.scrollTop=0;
    if(point)pocketLinks.get(point)?.focus();
  }
  function openEntry(id:string){
    const leaf=book?.find(l=>l.items.some(i=>i.id===id));
    if(leaf)choose(leaf,id);
  }

  function illustration(item:Clipping){
    return prints?.picture(item.site);
  }
  function photo(item:Clipping){
    if(item.revisit){
      visual.replaceChildren(conversationSticker(item.revisit));
      return;
    }
    const label=element("span","scrap-place");
    label.innerHTML=icon("place");
    label.append(element("span","",wind?dayLabel(item.at)+"　"+timeLabel(item.at):item.place??"小镇"),element("time","",timeLabel(item.at)));
    if(item.art){
      const open=button("",()=>play(item),"scrap-photo");
      const art=print(item.art);
      const link=element("span","scrap-play",playLabel(item.art)+(wind?"":"　↗"));
      label.append(link);
      art.addEventListener("error",()=>{
        if(!art.isConnected)return;
        const frame=element("div","scrap-photo");
        link.remove();frame.append(illustration(item)??map(item.site),label);open.replaceWith(frame);
      },{capture:true,once:true});
      open.append(art,label);visual.replaceChildren(open);
    }else{
      const frame=element("div","scrap-photo");
      const still=illustration(item)??readingPrint(item);
      still?.addEventListener("error",()=>still.replaceWith(map(item.site)),{capture:true,once:true});
      frame.append(still??map(item.site),label);visual.replaceChildren(frame);
    }
  }
  function detail(item:Clipping,single:boolean,cover:Clipping,links?:HTMLElement){
    const entry=element("section","scrap-entry");
    // The transcript and the paths back to this event share one disclosure.
    // Keep the direct reply and the physical paper on the page.
    const extra=wind?element("details","scrap-talk scrap-more"):undefined;
    const notes=extra??entry;
    const leadIn=!!(item.revisit&&item.past?.id&&item.past.id===cover.previousPurchase?.id);
    if(leadIn)entry.classList.add("scrap-lead-in");
    entry.dataset.entry=item.id;entry.tabIndex=-1;
    const when=element("div","scrap-when");
    if(!single){
      if(item.id===target)entry.setAttribute("aria-current","true");
      when.append(element("time","",span(item)));
      if(item.place&&!item.purchase&&(!wind||item.place!==title.textContent))when.append(element("span","",item.place));
      entry.append(when);
    }
    if(item.line)entry.append(element("p","scrap-line",item.line));
    if(item.opportunityAt!==undefined){
      const when=compact(new Date(item.opportunityAt).toISOString().slice(0,10))+" "+timeLabel(item.opportunityAt);
      notes.append(button(when+"　我留的机会",()=>showGifts(item.id),"scrap-chance"));
    }
    const retry=current?.retries?.find(r=>r.origin===item.id)?.next;
    if(retry)notes.append(button("再试的那次　"+dayLabel(retry.at)+" · "+retry.title,
      ()=>choose(byKey.get(retry.leaf),retry.id),"scrap-retry"));
    if(item.gift){
      const {at,item:name}=item.gift,tag=element("figure","scrap-gift");
      const label=element("figcaption","","我留给澪的");
      label.append(element("time","",compact(new Date(at).toISOString().slice(0,10))+"　"+timeLabel(at)));
      tag.append(label,element("strong","",name),element("span","","用上了"));
      entry.append(tag);
    }
    if(item.purchase){
      const {shop,item:name,paid}=item.purchase;
      const bill=element("figure","scrap-bill"),head=element("figcaption","",shop);
      bill.setAttribute("aria-label","购物小票");
      head.append(element("time","",compact(new Date(item.at).toISOString().slice(0,10))+"　"+timeLabel(item.at)));
      const line=element("p","",name);
      line.append(element("span","","实付"),element("b","",paid+" 元"));
      bill.append(head,line);entry.append(bill);
      const old=item.previousPurchase;
      if(old){
        const diff=paid-old.paid;
        const change=diff===0?"这回也一样":(diff>0?"这回多":"这回少")+"了 "+Math.abs(diff)+" 元";
        const back=button(dayLabel(old.at)+"　"+old.paid+" 元",()=>choose(byKey.get(old.leaf),old.id),"scrap-compare");
        back.setAttribute("aria-label","翻看"+dayLabel(old.at)+" "+timeLabel(old.at)+" 的"+name+"小票，实付 "+old.paid+" 元");
        const margin=element("div","scrap-difference");
        margin.append(back,element("span","",change));notes.append(margin);
      }
    }
    const first=item.revisit&&item.conversations[0];
    if(first){
      const quote=element("blockquote","scrap-voice");
      if(first.question)quote.append(element("p","scrap-question","你　"+first.question));
      quote.append(element("p","scrap-reply",first.speaker+"　"+first.reply));
      entry.append(quote);
    }
    for(const paper of [item.paper,item.note])if(paper){
      const prop=paperDetail();prop.show(paper);entry.append(prop.node);
    }
    const past=item.past;
    if(past&&!leadIn&&!item.note&&!(item.previousPurchase&&past.speaker==="当时"&&past.id===item.previousPurchase.id)){
      const samePage=past.leaf===current?.key;
      const back=button("",()=>turnBack(past),samePage?"scrap-echo scrap-here":"scrap-echo");
      const caption=past.leadIn?"商量时间":samePage?"你说":past.speaker==="你"?"你那天说":"翻到那天";
      const when=samePage?timeLabel(past.at):dayLabel(past.at);
      back.append(element("span","",when+"　"+caption));
      if(past.leadIn)back.append(element("span","scrap-echo-mio",past.leadSpeaker+"　"+past.leadIn));
      back.append(element("span","",(past.leadIn?"你　":"")+past.text));
      notes.append(back);
    }
    const end=element("div","scrap-entry-foot");
    const point=item.revisit?past:{id:item.point,text:item.line,at:item.at};
    const id=point?.id;
    if(item.art&&item!==cover){
      const open=button(playLabel(item.art),()=>play(item),"scrap-other-art");
      (extra&&id&&!world.ended?extra:end).append(open);
    }
    if(links)extra?.append(links);
    const more=first?item.conversations.slice(1):item.conversations;
    const transcript=first?"再往下读":more.length>1||more[0]?.question?"翻看当时的对话":"翻看澪当时的话";
    const related=extra?.childElementCount;
    if(more.length){
      const history=extra??element("details","scrap-talk");
      if(!extra)history.append(element("summary","",transcript));
      for(const t of more){
        const reply=element("blockquote");
        reply.append(element("time","",timeLabel(t.at)));
        if(t.question)reply.append(element("p","scrap-question","你　"+t.question));
        reply.append(element("p","scrap-reply",t.speaker+"　"+t.reply));
        history.append(reply);
      }
      if(!extra)end.append(history);
    }
    if(point&&id&&!world.ended){
      const draft=hasDraft();
      const text=point.text;
      const verb=item.revisit?"接着聊":"问问澪";
      const talk=button(draft?"接着写草稿":verb,()=>ask({id,line:dayLabel(point.at)+"　"+text}),"scrap-ask");
      talk.insertAdjacentHTML("afterbegin",icon("speech"));
      if(!draft)talk.setAttribute("aria-label",verb+"："+text);
      talk.title=draft?"先写完刚才的话，再换话题":"回到观察，和她聊这件事";
      if(!single&&!end.childElementCount&&!extra?.childElementCount&&!item.paper&&!item.note&&(!item.past||leadIn))when.append(talk);
      else end.append(talk);
    }
    if(extra?.childElementCount){
      const label=more.length?(related?"对话与前后记录":transcript):
        related===1&&item.previousPurchase?"上次的小票":"相关记录";
      extra.prepend(element("summary","",label));
      end.append(extra);
    }
    if(end.childElementCount)entry.append(end);
    return entry;
  }
  function draw(jump=false){
    if(!book?.length)return;
    const leaf=byKey.get(key)??bookmark(book)!;
    const old=current;current=leaf;key=leaf.key;
    sequence=all?[...book].sort((a,b)=>b.items.at(-1)!.at-a.items.at(-1)!.at):indexed.get(leaf[mode])!;
    position=sequence.indexOf(leaf);
    const keep=old?.key===key&&!jump;
    const scroll=keep?body.scrollTop:0;
    group.value=leaf[mode];
    const byDay=mode==="day";
    const multipleYears=sequence[0]!.day.slice(0,4)!==sequence.at(-1)!.day.slice(0,4);
    const date=(l:Leaf)=>multipleYears?l.day.replaceAll("-","."):compact(l.day);
    const focus=leaf.items.find(i=>i.id===target)??featured(leaf);
    const headline=(l:Leaf)=>l===leaf?focus:featured(l);
    if(!wind)quick.replaceChildren(...sequence.map(l=>new Option(byDay?l.subject:date(l)+"　"+headline(l).title,l.key)));
    quick.value=key;
    const inList=list.contains(document.activeElement);
    prints?.clear();
    list.replaceChildren(...sequence.map(l=>{
      const feature=headline(l),line=button("",()=>choose(l));
      const head=byDay?timeLabel(l.items[0]!.at):date(l);
      const text=byDay?l.subject:feature.title;
      line.title=head+"　"+text;
      if(wind){
        line.className="wind-index-item";
        const image=illustration(feature);
        if(image)line.append(image);else line.innerHTML=icon("memory");
        const caption=element("span","wind-subject");
        const date=multipleYears?fullDate(l.day):dateLabel(l.day);
        caption.append(element("strong","",text.split("。",1)[0]||text),element("time","",date+"　"+timeLabel(feature.at)));
        line.append(caption);
      }else line.append(element("time","",head),element("span","",text));
      if(l===leaf)line.setAttribute("aria-current","true");
      return line;
    }));
    if(wind&&inList)(list.children[position] as HTMLElement)?.focus({preventScroll:true});
    stampDate(numerals,leaf.day,true);
    shortDate.textContent=dateLabel(leaf.day);
    for(const link of [dateLink,shortDate]){
      link.title="查看"+fullDate(leaf.day)+"的生活档案";
      link.setAttribute("aria-label",link.title);
    }
    const single=leaf.items.length===1;
    title.textContent=byDay?leaf.subject:focus.title;
    if(wind&&focus.line?.replace(/[。？！]$/u,"")===title.textContent)
      title.textContent=focus.place&&leaf.items.every(i=>i.place===focus.place)?focus.place:dateLabel(leaf.day);
    // Move a short caption to the facing page only when the original
    // record still has a paper or keepsake to show on its own.
    const facing=!wind&&single&&!!(focus.paper||focus.note||focus.purchase||focus.gift)&&!!focus.line&&focus.line.length<=32;
    spread.classList.toggle("has-caption",facing);
    spread.classList.toggle("single-entry",single);
    list.hidden=!wind&&sequence.length===1;
    quick.hidden=wind||sequence.length===1;
    if(wind)footer.hidden=sequence.length===1;
    const sentence=facing?focus.line!:"";
    const stop=sentence.lastIndexOf("，")+1;
    caption.textContent=sentence.slice(0,stop);
    caption.append(element("span","",sentence.slice(stop)));
    caption.hidden=!facing;
    // When a physical keepsake is the story, let it occupy the print's
    // space. The index still shows the location; playable photos stay openable.
    const keepsake=wind&&!focus.art&&!focus.revisit&&!!(focus.paper||focus.note||focus.purchase||focus.gift);
    right.classList.toggle("keepsake",keepsake);
    stamp.textContent=keepsake&&single?dateLabel(leaf.day)+"　"+timeLabel(focus.at):
      wind&&single&&focus.began===undefined?"":single?span(focus):weekday(leaf.day);
    count.textContent=(position+1)+"　/　"+sequence.length;
    prev.disabled=position===0;next.disabled=position===sequence.length-1;
    const id=JSON.stringify([leaf,world.ended,hasDraft(),target]);
    if(keepsake)visual.replaceChildren();
    else if(wind||signature!==id||jump)photo(focus);
    if(signature===id&&!jump){revealDate();return;}
    signature=id;
    const opened=keep?[...body.querySelectorAll("details")].map(d=>d.open):[];
    const archiveLink=right.querySelector<HTMLButtonElement>(".wind-open-day");
    const links=element("aside","scrap-links");
    const related=(destinations:Leaf["before"],prefix:string)=>{
      for(const dest of destinations){
        const other=byKey.get(dest.leaf),item=other?.items.find(i=>i.id===dest.id);
        if(!other||!item||leaf.retries?.some(r=>r.next.id===dest.id)||
          leaf.items.some(i=>!i.note&&i.past?.id===dest.id||i.previousPurchase?.id===dest.id))continue;
        const when=dateLabel(other.day)+(other.items.length>1?" "+timeLabel(item.at):"");
        links.append(button(prefix+"　"+when+" · "+item.title,()=>choose(other,dest.id)));
      }
    };
    related(leaf.before,"翻回");related(leaf.after,"后来");
    const inline=wind&&single&&links.childElementCount?links:undefined;
    body.replaceChildren(...leaf.items.map(i=>detail(i,single,focus,inline)));
    if(archiveLink){
      const actions=single&&body.querySelector(".scrap-entry-foot:has(.scrap-ask:only-child)");
      (actions||right).append(archiveLink);
    }
    if(wind&&!single&&links.childElementCount){
      const more=element("details","scrap-talk scrap-more");
      more.append(element("summary","","相关页"),links);body.append(more);
    }else if(!wind&&links.childElementCount){
      const foot=single&&body.querySelector(".scrap-entry-foot");
      if(foot)foot.before(links);
      else body.append(links);
    }
    body.querySelectorAll("details").forEach((d,i)=>d.open=!!opened[i]);
    // A result can share its date with a long appointment slip. Land on
    // the actual result; preserve the reader's place on subsequent ticks.
    body.style.removeProperty("--turn-space");
    // Install the photo and the full facing page before measuring either
    // scroll box. A new book has no previous offset to restore.
    revealDate();
    if(!single){
      const entry=body.children[leaf.items.indexOf(focus)] as HTMLElement;
      if(target||entry.offsetTop+entry.offsetHeight>body.clientHeight){
        const top=Math.max(0,entry.offsetTop-6);
        // Don't leave just the preceding ask / transcript buttons at
        // the top of this page, detached from their event.
        const gap=top+body.clientHeight-body.scrollHeight;
        // The handwriting can reflow by a line as the page opens. Size
        // the final entry against the page, not that transient line count.
        if(entry===body.lastElementChild&&(gap<110||focus.previousPurchase))entry.style.minBlockSize="calc(100% + .6em)";
        else if(gap>0&&gap<110)body.style.setProperty("--turn-space",gap+"px");
        if(!keep)body.scrollTop=top;
      }else if(!keep)body.scrollTop=0;
    }
    if(old&&(keep||single))body.scrollTop=scroll;
    if(jump&&target){
      const entry=body.children[leaf.items.indexOf(focus)] as HTMLElement;
      entry.focus({preventScroll:true});
    }
    if(!keep&&old&&document.documentElement.dataset.motion!=="reduced"&&!matchMedia("(prefers-reduced-motion:reduce)").matches){
      const shift=old.day>leaf.day?-10:10;
      body.animate([{opacity:.25,transform:"translateX("+shift+"px)"},{opacity:1,transform:"none"}],{duration:200,easing:"ease-out"});
    }
  }
  function revealDate(){
    if(list.hidden)return;
    const marked=list.children[position] as HTMLElement;
    if(wind&&list.scrollWidth>list.clientWidth)list.scrollLeft=marked.offsetLeft-(list.clientWidth-marked.offsetWidth)/2;
    if(marked.offsetTop<list.scrollTop||marked.offsetTop+marked.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=Math.max(0,marked.offsetTop-(list.clientHeight-marked.offsetHeight)/2);
  }
  function refresh(){
    const next=world.scrapbook();
    if(next!==book){
      book=next;
      blank.hidden=!!book.length;spread.hidden=footer.hidden=!book.length;
      indexBook();indexMarks();indexGifts();draw();
    }else if(current&&signature!==JSON.stringify([current,world.ended,hasDraft(),target]))draw();
    for(const b of body.querySelectorAll<HTMLButtonElement>(".scrap-ask"))b.disabled=world.busy;
    for(const b of calendar.querySelectorAll<HTMLButtonElement>(".scrap-date-now")){
      b.disabled=world.busy;
      const label=hasDraft()?"接着写":"问问她";
      if(b.lastElementChild!.textContent!==label)b.lastElementChild!.textContent=label;
    }
  }
  function reset(){
    if(marks.matches(":popover-open"))marks.hidePopover();
    if(pocket.matches(":popover-open"))pocket.hidePopover();
    prints?.clear();
    current=book=undefined;mode="subject";all=wind;key=signature=target="";sequence=[];
    indexed.clear();byKey.clear();pocketLinks.clear();
    for(const el of [calendar,choices,gifts,list,visual,quick,group,title,stamp,count,body])el.replaceChildren();
    spread.hidden=blank.hidden=true;
  }
  return {node,pager:footer,refresh,reset,showGifts,openEntry,dispose:()=>prints?.dispose()};
}
