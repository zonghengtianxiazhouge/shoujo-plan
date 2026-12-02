import type { PlayerRuntime } from "./runtime.ts";
import { element, pageSection, setText, timeLabel, dateLabel } from "./reading-pages.ts";

export function createConversationPage(world:PlayerRuntime,redraw:()=>void) {
  const node=pageSection("conversation");node.classList.add("conversation-page");node.setAttribute("aria-label","和澪交流");
  const heading=element("header","page-heading conversation-heading");heading.append(element("h2","","和澪交流"));
  const empty=element("div","conversation-empty");empty.append(element("span","conversation-monogram","澪"),element("h3","","从一句话开始"),
    element("p","muted","那些说过的话，会慢慢留在这里。"));
  const thread=element("div","conversation-list");thread.id="thread";thread.setAttribute("role","log");thread.setAttribute("aria-label","交流记录");thread.setAttribute("aria-live","off");
  const retry=element("button","ui-button retry-conversation","重试未完成的交流与日记");retry.id="retry";retry.type="button";retry.hidden=true;
  const note=element("p","inline-notice");note.id="conversation-note";note.setAttribute("role","status");
  const announcement=element("p","sr-only");announcement.setAttribute("aria-live","polite");
  node.append(heading,empty,thread,retry,note,announcement);
  let lastKey="",knownReply="",first=true;
  const messages=new Map<string,HTMLElement>();
  const jump=element("button","new-reply-button","有新回复 · 回到最新");jump.type="button";jump.hidden=true;node.append(jump);
  jump.onclick=()=>{node.scrollTop=node.scrollHeight;jump.hidden=true;};
  node.addEventListener("scroll",()=>{if(node.scrollHeight-node.scrollTop-node.clientHeight<100)jump.hidden=true;},{passive:true});
  retry.onclick=async()=>{
    if(world.busy||world.ended)return;
    try{world.activate();const task=world.interact(g=>g.retry());setText(note,"正在继续处理…");redraw();await task;setText(note,"已处理可以继续的任务。");}
    catch(e){setText(note,e instanceof Error?e.message:"这次未能完成，可以稍后重试。");}finally{redraw();}
  };
  type Message={id:string;at:number;speaker:"player"|"mio";text:string;source:string;delivery:string};
  function refresh(active:boolean) {
    const journal=world.game!.journal();retry.hidden=!journal.retry;retry.disabled=world.busy||world.ended;
    const rows:Message[]=[];
    for(const turn of journal.conversation){
      if(turn.input!==null)rows.push({id:turn.id+"-input",at:turn.at,speaker:"player",text:turn.input,source:"",delivery:turn.delivery});
      if(turn.reply)rows.push({id:turn.id+"-reply",at:turn.reply.at,speaker:"mio",text:turn.reply.text,source:turn.reply.source,delivery:""});
    }
    rows.sort((a,b)=>a.at-b.at);
    const key=JSON.stringify(rows);if(key===lastKey)return;lastKey=key;empty.hidden=rows.length>0;
    const top=node.scrollTop,atEnd=node.scrollHeight-node.scrollTop-node.clientHeight<100;
    const visibleIds=new Set(rows.map(m=>m.id));
    for(const [id,message] of messages){if(!visibleIds.has(id)){message.remove();messages.delete(id);}}
    for(let index=0;index<rows.length;index++){
      const message=rows[index]!;let entry=messages.get(message.id);
      if(!entry){
        entry=element("article","message message-"+message.speaker);entry.dataset.messageId=message.id;
        entry.append(element("div","message-meta"),element("p","message-text"),element("p","message-delivery"));messages.set(message.id,entry);
      }
      const meta=entry.children[0] as HTMLElement,body=entry.children[1] as HTMLElement,delivery=entry.children[2] as HTMLElement;
      const date=new Date(message.at).toISOString().slice(0,10);
      setText(meta,`${message.speaker==="player"?"你":"朝仓澪"}　${dateLabel(date)} ${timeLabel(message.at)}${message.source?" · "+message.source:""}`);
      setText(body,message.text);setText(delivery,message.delivery);delivery.hidden=!message.delivery;
      if(thread.children[index]!==entry)thread.insertBefore(entry,thread.children[index]??null);
    }
    const latest=rows.filter(m=>m.speaker==="mio").at(-1),newReply=latest&&latest.id!==knownReply;
    if(newReply&&!first){setText(announcement,"澪有了一条新回复。" + (active?latest.text:""));if(!atEnd)jump.hidden=false;}
    knownReply=latest?.id??"";
    if(first||atEnd){if(active)node.scrollTop=node.scrollHeight;}else node.scrollTop=top;
    first=false;
  }
  return {node,refresh,reset(){messages.clear();thread.replaceChildren();lastKey=knownReply="";first=true;jump.hidden=true;setText(note,"");},
    latest(){return world.game!.journal().conversation.filter(t=>t.reply).sort((a,b)=>a.reply!.at-b.reply!.at).at(-1);},
    bottom(){node.scrollTop=node.scrollHeight;jump.hidden=true;}};
}
