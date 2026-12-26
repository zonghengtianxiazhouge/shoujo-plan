import { dateIndex } from "./wind-index.ts";
import { print, readingPrint } from "./album.ts";
import { icon } from "./icons.ts";
import { postcard, stampDate } from "./folio-elements.ts";
import { publicArchiveKinds, fullArchiveKinds } from "./archive-presentation.ts";
import { DAY_MS } from "../core/clock.ts";
import { maxImportChars } from "../storage/timeline.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { downloadFile, element, setText, timeLabel } from "./reading-elements.ts";

const isoDate=(at:number)=>new Date(at).toISOString().slice(0,10);
function labeled(label:string,field:HTMLElement) {
  const group=element("label","archive-field");group.append(element("span","",label),field);return group;
}
function button(id:string,label:string) {
  const b=element("button","ui-button",label);b.type="button";b.id=id;return b;
}

export function createDateArchive(world:PlayerRuntime,wind=false) {
  const node=element("section","archive-reader");
  const branch=element("select"),date=element("input"),kind=element("select");branch.id="archive-branch";date.id="archive-date";date.type="date";
  kind.id="archive-kind";let full:boolean|undefined;
  const fields=element("div","archive-fields"),dateButtons=element("div","folio-pager");
  const earlier=button("archive-previous","前一天"),later=button("archive-next","后一天"),latest=button("archive-latest","最近一天");
  const timeline=labeled("时间线",branch);
  dateButtons.append(earlier,later,latest);fields.append(timeline,labeled("内容",kind));
  const info=element("p","settings-help"),entries=element("ol","archive-day-list");entries.id="archive-day-entries";
  const empty=element("p","muted"),actions=element("div","archive-actions"),download=button("export-timeline","下载这条时间线");
  const downloadDay=button("export-archive-day","下载所选日期");
  const upload=element("input");upload.type="file";upload.accept=".json,application/json";upload.id="import-timeline";
  const open=element("label","settings-file","打开只读档案");open.append(upload);actions.append(downloadDay,download,open);
  for(const item of [downloadDay,download,open])item.insertAdjacentHTML("afterbegin",icon(item===open?"load":"save"));
  const notice=element("p","settings-help");notice.id="archive-import-note";notice.setAttribute("role","status");
  const index=element("aside","archive-index"),page=element("article","archive-leaf");
  const heading=element("h3"),reader=element("header","archive-date-heading");
  const picker=element("label","archive-date-pick"),picture=element("figure","archive-print"),map=postcard();
  const paper=element("div","archive-paper"),explain=element("details","archive-source");
  heading.className="folio-date";date.setAttribute("aria-label","日期");
  picker.append(heading,date);reader.append(picker);
  explain.append(element("summary","","时间线说明"),info);
  const days=wind?dateIndex("选择档案日期",day=>chooseDay(day),"history"):undefined;
  if(days){
    const files=element("details","archive-files");
    files.append(element("summary","","档案管理"),actions,explain);
    index.append(element("h2","wind-heading","生活档案"),days.list,reader,files,notice);
  }else index.append(reader,picture,actions,notice,explain);
  const visibility=element("p","archive-visibility");
  visibility.hidden=true;
  const eye=()=>{
    const mark=element("span","archive-private");
    mark.innerHTML=icon("observe");mark.title="仅全知视角可见";
    mark.setAttribute("role","img");mark.setAttribute("aria-label",mark.title);
    return mark;
  };
  paper.append(visibility,entries,empty);page.append(fields,paper);
  node.append(index,page);
  let selectedId="",selectedDate="",choicesKey="",entriesKey="",pageKey="",message="";
  // A day export and the complete timeline may share an origin. Number the
  // actual records, not their origins or their changing positions in the menu.
  const history=new Map<string,number>();
  const book=world.timelines;
  node.hidden=!book;
  function refresh() {
    if (!book) return;
    if (full!==world.transparent) {
      full=world.transparent;
      const previous=kind.value, kinds=full ? fullArchiveKinds : publicArchiveKinds;
      kind.replaceChildren(new Option("按时间阅读",""),...Object.entries(kinds).map(([id,label])=>new Option(label,id)));
      if (Object.hasOwn(kinds,previous)) kind.value=previous;
    }
    const choices=book.choices(), selected=choices.find(c=>c.key===selectedId)??choices[0]!;
    selectedId=selected.key;
    for(const c of choices.slice().reverse())if(!c.live&&!history.has(c.key))history.set(c.key,history.size+1);
    const label=(c:typeof selected)=>c.live?"当前时间线":"历史 "+history.get(c.key);
    const options=choices.map(c=>[c.key,label(c)+" · "+isoDate(c.through)+(c.live?"":" "+timeLabel(c.through))] as const);
    const key=JSON.stringify(options);
    if (choicesKey!==key) {branch.replaceChildren(...options.map(([id,text])=>new Option(text,id)));choicesKey=key;}
    branch.value=selectedId;
    branch.title=branch.selectedOptions[0]?.textContent??"";
    timeline.dataset.caption=label(selected);
    date.min=isoDate(selected.from);date.max=isoDate(selected.through);
    if (selectedDate && (selectedDate<date.min || selectedDate>date.max)) selectedDate="";
    const chosen=selectedDate||date.max;
    if(days){
      const from=Date.parse(date.min),to=Date.parse(date.max);
      const start=Math.min(to,Math.max(5*DAY_MS+from,Date.parse(chosen)+2*DAY_MS));
      const dates=Array.from({length:6},(_,i)=>start-i*DAY_MS).filter(at=>at>=from).map(isoDate);
      days.show(dates,chosen,undefined,selected.live?date.max:undefined);
      reader.hidden=to-from<6*DAY_MS;
      dateButtons.hidden=from===to;
      setText(heading,"跳至日期　"+chosen);
    }else stampDate(heading,chosen,true);
    if (document.activeElement!==date || !date.value) date.value=chosen;
    earlier.disabled=chosen===date.min;later.disabled=chosen===date.max;latest.disabled=!selectedDate;
    const origin=selected.origin;
    const parents=choices.filter(c=>c.origin.id===origin.parent);
    const source=parents.length===1?label(parents[0]!)+" 的存档":"手动存档";
    const lineage=origin.forkAt===null ? "这条时间线从开局开始。" :
      "从"+source+"继续，起点是 "+isoDate(origin.forkAt)+" "+timeLabel(origin.forkAt)+"。";
    setText(info,lineage+" 本机只保留最近的时间线，下载后可长期保存。");
    const day=Math.floor(Date.parse(chosen+"T00:00:00Z")/DAY_MS);
    const rows=book.day(selectedId,day).filter(e=>!kind.value || e.id===kind.value);
    const pageId=JSON.stringify([selectedId,chosen,kind.value]);
    const content=JSON.stringify([pageId,rows]);
    if (content!==entriesKey) {
      entriesKey=content;
      const reset=pageKey!==""&&pageKey!==pageId;
      pageKey=pageId;
      // Printed matter belongs to the active life only. Imported timelines
      // cannot borrow a picture from a different world on the same date.
      const items=selected.live?world.scrapbook().filter(leaf=>leaf.day===chosen).flatMap(leaf=>leaf.items):[];
      const recent=wind?[]:items.slice().reverse();
      const photo=recent.find(i=>i.art)??recent.find(i=>i.site);
      picture.hidden=!photo;
      if(photo)picture.replaceChildren(photo.art?print(photo.art):readingPrint(photo)??map(photo.site),
        element("figcaption","",(photo.place??"小镇")+"　"+timeLabel(photo.at)));
      const privateCount=rows.filter(e=>e.visibility).length;
      visibility.hidden=!privateCount;
      if(privateCount)visibility.replaceChildren(eye(),"仅全知视角可见");
      else visibility.replaceChildren();
      entries.replaceChildren(...rows.map(e=>{
        const row=element("li"),clock=element("time","",timeLabel(e.atMs)),text=element("div");
        clock.dateTime=new Date(e.atMs).toISOString();clock.title=clock.dateTime;
        const place=items.find(i=>i.place&&i.at===e.atMs&&i.line===e.payload)?.place;
        const kindLabel=fullArchiveKinds[e.id as keyof typeof fullArchiveKinds];
        const tag=element("span","archive-kind",[place,kind.value?"":kindLabel].filter(Boolean).join(" · "));
        const line=element("p","",String(e.payload));
        if(e.visibility&&privateCount<rows.length)(tag.hasChildNodes()?tag:line).prepend(eye());
        if(tag.hasChildNodes())text.append(tag);
        text.append(line);row.append(clock,text);return row;
      }));
      // One DOM replacement keeps the current scroll offset if new rows
      // arrive. Only an explicit change of day, branch or filter starts over.
      if(reset)paper.scrollTop=0;
    }
    empty.hidden=rows.length>0;
    setText(empty,kind.value?"这一天没有这一类记录。":"这一天还没有留下记录。");
    setText(notice,[message,world.archiveNotice].filter(Boolean).join(" "));
  }
  const chooseDay=(day:string)=>{selectedDate=day;date.value=day;refresh();};
  function step(delta:number){chooseDay(isoDate(Date.parse(date.value+"T00:00:00Z")+delta*DAY_MS));}
  earlier.onclick=()=>step(-1);later.onclick=()=>step(1);latest.onclick=()=>chooseDay("");
  branch.onchange=()=>{selectedId=branch.value;selectedDate="";refresh();};
  date.onchange=()=>{if(date.value && date.validity.valid)chooseDay(date.value);};
  kind.onchange=refresh;
  async function exportFile(day?:number) {
    if (!book) return;
    try {
      const suffix=day===undefined?"时间线":isoDate(day*DAY_MS);
      const exported=await downloadFile("少女计划-"+suffix+".json",book.file(selectedId,day));
      message=exported?"":"已取消。";refresh();
    } catch{message="档案下载失败，请重试。";refresh();}
  }
  download.onclick=()=>exportFile();
  downloadDay.onclick=()=>exportFile(Math.floor(Date.parse(date.value+"T00:00:00Z")/DAY_MS));
  upload.onchange=async()=>{
    const file=upload.files?.[0];upload.value="";if (!file || !book) return;
    try {
      if(file.size>maxImportChars*4)throw Error("人生档案文件太大");
      const id=world.openArchiveFile(await file.text());
      if (id) {selectedId=id;selectedDate="";}
      message=id?"已打开历史档案。":"已收录只读结局档案。";
    } catch {message="档案未能打开，请检查文件格式和大小。当前进度未改变。";}
    refresh();
  };
  // A scrapbook date belongs to the current life even if an imported timeline
  // is open. Ordinary bookmark switches do not change the reader's selection.
  function selectLiveDay(day:string){
    const live=book?.choices().find(choice=>choice.live);
    if(!live||day<isoDate(live.from)||day>isoDate(live.through))return false;
    selectedId=live.key;selectedDate=day;
    return true;
  }
  function clear(){entries.replaceChildren();visibility.hidden=true;visibility.replaceChildren();entriesKey=pageKey="";kind.replaceChildren();full=undefined;}
  return {node,pager:dateButtons,refresh,clear,selectLiveDay,reset(){selectedId="";selectedDate="";message="";clear();}};
}

export function createPersonInspector(world:PlayerRuntime) {
  const node=element("section","person-inspector");node.id="character-inspector";node.hidden=true;
  const person=element("select");person.id="inspector-person";
  const here=element("p","page-intro"),groups=element("div","inspector-groups");
  node.append(labeled("查看人物",person),here,groups);
  const sections=new Map<string,{body:HTMLElement;key:string}>();
  function clear() {node.hidden=true;person.replaceChildren();here.textContent="";groups.replaceChildren();sections.clear();}
  function refresh() {
    if (!world.transparent){if (!node.hidden) clear();return;}
    node.hidden=false;
    if (!person.length) person.replaceChildren(...world.inspectorPeople().map(p=>new Option(p.name,p.id)));
    const data=world.inspectPerson(person.value);if (!data) return;
    setText(here,data.name+" · "+data.here);
    for (const group of data.sections) {
      let section=sections.get(group.title);
      if (!section) {
        const details=element("details","inspector-section"),list=element("dl");
        if (["身心状态","物品","人格"].includes(group.title)) list.classList.add("inspector-metrics");
        details.open=sections.size===0;details.append(element("summary","",group.title),list);
        groups.append(details);section={body:list,key:""};sections.set(group.title,section);
      }
      const key=JSON.stringify(group.rows);if (key===section.key)continue;section.key=key;
      section.body.replaceChildren(...group.rows.map(r=>{
        const pair=element("div",r.value.length>22?"inspector-wide":"");pair.append(element("dt","",r.label),element("dd","",r.value));return pair;
      }));
      if (!group.rows.length) section.body.append(element("div","muted","暂时没有相关记录。"));
    }
  }
  person.onchange=refresh;
  return {node,refresh,clear};
}
