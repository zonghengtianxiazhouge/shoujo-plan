import type { ModelDiagnostics } from "../model/diagnostics.ts";
import { modelDiagnosticsAvailable } from "../model/diagnostics.ts";
import { createTurnModelDiagnostics } from "./model-diagnostics-panel.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { voiceBlocked } from "../app/mio-session.ts";
import { element, setText, timeLabel, dateLabel } from "./reading-elements.ts";
import { icon } from "./icons.ts";
import { quotedNote } from "../content/town/notebook.ts";
import type { Gesture } from "../interaction/voice-book.ts";
import { drawing, makeKeepsakes } from "./voice-keepsakes.ts";

const actionLines:Record<Gesture,string>={
  look:"澪抬起头，往四周看了看。",wave:"澪抬起手，轻轻挥了挥。",
  nod:"澪点了点头。",shake:"澪摇了摇头。",heart:"澪弯起手指，比了个心。",
  rock:"澪出了石头。",paper:"澪出了布。",scissors:"澪出了剪刀。"
};

type Turns=ReturnType<NonNullable<PlayerRuntime["game"]>["journal"]>["conversation"];
const happening=(t:Turns[number])=>t.pauseAt!==undefined?t.delivery:t.result??(t.motion?actionLines[t.motion.gesture]:"");
type Message={id:string;owner:string;at:number;speaker:"player"|"mio"|"status";text:string;delivery:string;retry:boolean;edit?:boolean;queued?:boolean|undefined;route?:Turns[number]["route"]};
type VoiceIssue=keyof typeof voiceBlocked;
const actionFor=(issue?:VoiceIssue)=>issue==="connect"?"重新连接":issue==="express"?"去开启":"重试";
const noteTitle="给下次留张便签";
const requestNote=(line:string)=>noteTitle+"「"+line+"」";
function originalWords(t:Turns[number]){
  const text=t.input??"";
  const line=t.pointedAt&&t.paper!==false?quotedNote(text):undefined;
  // Old saves have no mode bit. Only unwrap the exact text emitted by the pencil.
  return line&&requestNote(line)===text?{text:line,paper:true}:{text,paper:false};
}

/** Session-local presentation: only a committed reply can create a bubble. Boot, restore and
 * offline catch-up establish baselines. No view event submits or settles a world input. */
export function sceneConversation(world:PlayerRuntime,scene:HTMLElement,footer:HTMLElement,redraw:()=>void,confirmFirst?:()=>Promise<boolean>|undefined,
  configure?:(target:"connect"|"express")=>void) {
  footer.innerHTML=`<div class="talk-about" hidden><span id="talk-subject"></span>
    <button type="button" aria-label="取消这件事，保留输入" title="换个话题">${icon("close")}</button></div>
    <div id="failed-line" hidden>
      <span role="status">未送达</span><span class="original-line"></span>
      <button type="button" class="retry-line">重试</button><button type="button" class="edit-line">修改</button>
    </div>
    <div id="voice-notice" hidden><span role="status"></span><button id="voice-settings" type="button"></button></div>
    <form id="dialogue" class="dialogue-composer" autocomplete="off">
    <button type="button" id="conversation-history" class="icon-button" title="交流记录" aria-label="交流记录" aria-haspopup="dialog" aria-controls="conversation-log">${icon("history")}<span class="talk-unread" hidden></span></button>
    <div id="note-heading" hidden><label for="words">${noteTitle}</label><span id="note-count"></span></div>
    <span class="note-quote" aria-hidden="true">「</span>
    <label for="words" id="speech-label" class="sr-only">和澪说句话</label><textarea id="words" rows="1" placeholder="和澪说点什么…" maxlength="240"></textarea>
    <span class="note-quote" aria-hidden="true">」</span>
    <button type="button" id="write-note" aria-pressed="false" hidden>${icon("pencil")}<span>请她记下</span></button>
    <button type="button" id="fold-chat" title="收起交流（Esc）" aria-label="折叠输入框"><svg viewBox="0 0 24 24" aria-hidden="true" class="icon"><path d="M5 9l7 7 7-7" stroke="currentColor" stroke-width="2" fill="none"/></svg></button>
    <button type="submit" class="send-button">${icon("send")}<span>发送</span></button></form>
    <p id="composer-status" class="composer-status" role="status"></p><button type="button" class="text-button" id="retry-send" hidden>发送失败，点击重试</button>
    <button type="button" class="text-button" id="skip-resend" hidden>不重试，继续写</button>`;
  const bubble=element("aside","scene-reply");bubble.id="reply-preview";bubble.hidden=true;bubble.dataset.noSwipe="";
  bubble.innerHTML='<strong>澪</strong><p tabindex="0"></p><button type="button" class="text-button" aria-label="收起这条回复">收起</button>';
  const pose=element("span","voice-pose"), answers=element("div","voice-answers");
  answers.setAttribute("role","group");answers.setAttribute("aria-label","回答澪");
  bubble.append(pose,answers);
  let trialId="",dismissed="",replay:Turns[number]|undefined,described=false;
  function option(label:string,words:string){
    const button=element("button","voice-answer",label);button.type="button";
    button.onclick=()=>{
      if(trialId&&trialId===world.game?.currentTrial()?.id)void sendLine(words,true);
    };
    return button;
  }
  const guesses=[option("挥手","你挥手了。"),option("点头","你点头了。"),option("摇头","你摇头了。"),option("没看清","我没看清。")];
  const again=element("button","voice-again","再看一次");
  again.type="button";
  again.onclick=()=>{
    const current=world.game?.currentTrial();
    if(current&&trialId===current.id){replay=current;redraw();}
  };
  const describe=element("button","voice-caption","动作描述");
  describe.type="button";describe.onclick=()=>{described=!described;redraw();};
  answers.hidden=true;
  const log=element("dialog","scene-talk-log");log.id="conversation-log";log.dataset.noSwipe="";log.setAttribute("aria-labelledby","conversation-title");
  log.innerHTML=`<header><h2 id="conversation-title">交流记录</h2><button type="button" id="conversation-close" class="ui-button" autofocus>关闭</button></header>
    <div id="talk-scroll" tabindex="0" role="region" aria-label="消息列表"><p id="talk-empty" class="muted">还没有交流记录。</p>
    <div id="thread" class="conversation-list" role="log" aria-live="off" aria-label="交流记录"></div></div>
    <button type="button" class="new-reply-button" hidden>新消息</button><p id="conversation-note" class="inline-notice" role="status"></p>`;
  const announce=element("span","sr-only");announce.setAttribute("role","status");
  scene.prepend(bubble);scene.append(log,announce);
  const form=footer.querySelector<HTMLFormElement>("#dialogue")!,input=form.querySelector("textarea")!,send=form.querySelector<HTMLButtonElement>(".send-button")!;
  const about=footer.querySelector<HTMLElement>(".talk-about")!,subject=about.querySelector("span")!,cancel=about.querySelector("button")!;
  const pencil=form.querySelector<HTMLButtonElement>("#write-note")!,heading=form.querySelector<HTMLElement>("#note-heading")!;
  const count=heading.querySelector("span")!,label=form.querySelector<HTMLElement>("#speech-label")!;
  type Point={id:string;line:string};
  let pointedAt:string|undefined,writable:Point|undefined,lastReply:Point|undefined,writing=false;
  // Preserve the intrinsic line height (e.g. 41.2 CSS px at 125% on Windows).
  // Re-applying rounded scrollHeight to a single line forces a scrollbar.
  const fit=()=>{
    input.style.height="";
    if(input.scrollHeight>input.clientHeight)input.style.height=Math.min(input.scrollHeight+2,130)+"px";
  };
  function changePaper(on:boolean){
    writing=on;
    form.toggleAttribute("data-writing",on);
    label.hidden=on;heading.hidden=!on;
    pencil.setAttribute("aria-pressed",String(on));
    pencil.innerHTML=(on?icon("speech"):icon("pencil"))+"<span>"+(on?"改成说话":"请她记下")+"</span>";
    pencil.title=on?"改成说话，保留输入":"请澪把这句话写在便签上";
    input.placeholder=on?"留给下次的一句话…":"和澪说点什么…";
    if(on)input.setAttribute("aria-describedby",subject.id+" "+count.id);
    else if(pointedAt)input.setAttribute("aria-describedby",subject.id);
    else input.removeAttribute("aria-describedby");
    input.removeAttribute("aria-invalid");
    if(!footer.hidden)fit();
  }
  function pointAt(selected?:{id:string;line:string}){
    if(writing)changePaper(false);
    pointedAt=selected?.id;about.hidden=!selected;
    writable=selected?world.notePoint(selected):undefined;
    setText(subject,selected?.line??"");
    if(selected)input.setAttribute("aria-describedby",subject.id);
    else input.removeAttribute("aria-describedby");
  }
  pencil.onclick=()=>{
    if(sending||disabled())return;
    if(!writing){
      const chosen=pointedAt?writable:lastReply;
      if(!chosen||!world.notePoint(chosen))return;
      if(!pointedAt)pointAt(chosen);
    }
    changePaper(!writing);
    input.focus({preventScroll:true});redraw();
  };
  cancel.onclick=()=>{pointAt();input.focus({preventScroll:true});redraw();};
  const openButton=form.querySelector<HTMLButtonElement>("#conversation-history")!,dot=openButton.querySelector<HTMLElement>("span.talk-unread")!;
  const status=footer.querySelector<HTMLElement>("#composer-status")!,resend=footer.querySelector<HTMLButtonElement>("#retry-send")!;
  const failedLine=footer.querySelector<HTMLElement>("#failed-line")!,original=failedLine.querySelector<HTMLElement>(".original-line")!;
  const failure=failedLine.querySelector<HTMLElement>('[role="status"]')!;
  const notice=footer.querySelector<HTMLElement>("#voice-notice")!,reason=notice.querySelector("span")!,settings=notice.querySelector("button")!;
  const retryLine=failedLine.querySelector<HTMLButtonElement>(".retry-line")!,editLine=failedLine.querySelector<HTMLButtonElement>(".edit-line")!;
  const scroll=log.querySelector<HTMLElement>("#talk-scroll")!,thread=log.querySelector<HTMLElement>("#thread")!,note=log.querySelector<HTMLElement>("#conversation-note")!;
  const jump=log.querySelector<HTMLButtonElement>(".new-reply-button")!,empty=log.querySelector<HTMLElement>("#talk-empty")!;
  let previous:Turns|undefined,known=new Set<string>(),bubbleText="",sending=false,owner="",suppress=false;
  let rendered:Turns|undefined,disabledLast="";
  let editing:Turns[number]|undefined,attempt=0,retryError="";
  let draftRoute:Turns[number]["route"],queueIssue:VoiceIssue|undefined,staleEdit=false;
  let inputIds=new Set<string>(),bubbleSpeaker:"你"|"澪"="澪",bubbleUntil=0;
  let paper:ReturnType<PlayerRuntime["replySlip"]>;
  function showBubble(speaker:"你"|"澪",text:string,id?:string){
    bubbleSpeaker=speaker;bubbleText=text;
    bubble.querySelector(".voice-sketch")?.remove();
    pose.hidden=answers.hidden=true;trialId="";described=false;
    bubble.removeAttribute("data-silent");
    lastReply=id?world.notePoint({turn:id}):undefined;
    paper=id?world.replySlip(id):undefined;
    // Only presentation time; never advance simulation or replay old speech on return.
    bubbleUntil=performance.now()+Math.min(16000,Math.max(5500,text.length*155));
    setText(bubble.querySelector("strong")!,speaker);
    bubble.dataset.speaker=speaker==="你"?"player":"mio";
  }
  const nodes=new Map<string,HTMLElement>();
  const keepsakes=makeKeepsakes(log,world,scroll,id=>{
    const node=nodes.get(id+"-reply")??nodes.get(id+"-input");
    if(!node)return;
    node.tabIndex=-1;node.focus({preventScroll:true});node.scrollIntoView({block:"center"});
  });
  const modelTraces=new Map<string,ReturnType<typeof createTurnModelDiagnostics>>();
  let traceVersion=-1, activeTrace:ModelDiagnostics|undefined, unsubscribeTrace:()=>void=()=>{};
  function purgeTrace(){
    keepsakes.reset();
    for(const view of modelTraces.values()){view.update([]);view.node.remove();}
    modelTraces.clear();traceVersion=-1;
  }
  log.addEventListener("close",()=>{if(!log.open)purgeTrace();});
  const disabled=()=>world.busy||world.ended||world.catchingUp;
  const bottom=()=>{scroll.scrollTop=scroll.scrollHeight;jump.hidden=true;};
  const atBottom=()=>scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<48;
  const setUnread=(v:boolean)=>{dot.hidden=!v;openButton.setAttribute("aria-label",v?"交流记录，有新回复":"交流记录");};
  function dismiss(){bubbleText="";bubbleUntil=0;setText(bubble.querySelector("p")!,"");bubble.hidden=true;setUnread(false);}
  bubble.querySelector("button")!.onclick=()=>{dismissed=trialId;dismiss();(footer.hidden?document.getElementById("scene-talk-toggle"):openButton)?.focus({preventScroll:true});};
  openButton.onclick=()=>{if(log.open)return;dismiss();setText(note,"");log.showModal();rendered=undefined;renderLog(world.game!.journal().conversation);bottom();};
  function resumeDraft(){
    log.close();
    // close() first restores the history button. Hand the very next keystroke
    // back to the same textarea, without moving its caret to the end.
    if(!footer.hidden&&!input.disabled)input.focus({preventScroll:true});
  }
  log.querySelector<HTMLButtonElement>("#conversation-close")!.onclick=resumeDraft;
  log.oncancel=event=>{event.preventDefault();resumeDraft();};
  jump.onclick=bottom;scroll.onscroll=()=>{if(atBottom())jump.hidden=true;};
  retryLine.onclick=()=>void retry(owner);
  const occupied=()=>!!input.value||!!pointedAt||!!unsent||!!editing;
  const issueFor=(route?:Turns[number]["route"])=>world.busy&&!sending?"busy":world.game?.voiceIssue(route,true);
  const draftIssue=()=>world.game?.voiceIssue(editing?.route??draftRoute);
  const connectedRoute=():Turns[number]["route"]=>world.game?.models.ordinary?(world.game.aoniwa?"mind":"service"):undefined;
  function fix(issue?:VoiceIssue){
    if(issue!=="connect"&&issue!=="express")return;
    if(log.open)log.close();
    configure?.(issue);
  }
  settings.onclick=()=>fix(draftIssue()??queueIssue);
  function edit(id:string){
    const game=world.game,turn=game?.journal().conversation.find(t=>t.id===id);
    if(!game||!turn?.undelivered||!turn.input||sending||disabled()||occupied())return;
    if(log.open)log.close();
    editing=turn;owner=id;retryError="";resend.hidden=true;
    const words=originalWords(turn);
    pointAt(turn.pointedAt?game.subject(turn.pointedAt):undefined);
    input.value=words.text;if(words.paper)changePaper(true);
    fit();input.focus({preventScroll:true});redraw();
  }
  editLine.onclick=()=>{
    if(!editing){edit(owner);return;}
    if(editLine.disabled)return;
    if(staleEdit)draftRoute=editing.route;
    else {draftRoute=undefined;input.value="";pointAt();}
    editing=undefined;fit();resend.hidden=true;redraw();
    input.focus({preventScroll:true});
  };
  async function retry(id:string) {
    const game=world.game,turn=game?.journal().conversation.find(t=>t.id===id);
    if(sending||disabled()||!game||!turn||editing)return;
    const issue=issueFor(turn.route);
    if(issue){
      if(issue==="connect"||issue==="express"){owner=id;retryError="";}
      fix(issue);return;
    }
    if(!turn.retry)return;
    const serial=++attempt;
    sending=true;retryError="";
    if(log.open||resend.hidden)setText(log.open?note:status,"正在重试…");
    try{world.activate();const task=world.interact(g=>g.retryConversation(id));redraw();await task;}
    catch{
      if(world.game!==game||serial!==attempt)return;
      const problem=issueFor(turn.route);
      retryError=problem?voiceBlocked[problem]:"暂时无法重试，请稍后再试。";
    }finally{
      if(world.game===game&&serial===attempt){
        sending=false;
        if(!log.open)owner=id;
        setText(note,retryError);if(owner!==id)retryError="";
        setText(status,"");redraw();
      }
    }
  }
  function renderLog(turns:Turns){
    const trace=modelDiagnosticsAvailable?world.game?.diagnostics:undefined;
    if(trace!==activeTrace){
      unsubscribeTrace();purgeTrace();activeTrace=trace;
      unsubscribeTrace=trace?.onClear(purgeTrace)??(()=>{});
    }
    const nextTraceVersion=trace?.enabled?trace.version:-1;
    if(!log.open)return;
    const locked=disabled()||sending||!!editing;
    const controls=[locked,occupied(),world.game?.models.ordinary,issueFor()].join("|");
    if(turns===rendered&&disabledLast===controls&&traceVersion===nextTraceVersion)return;
    traceVersion=nextTraceVersion;
    keepsakes.render(turns);
    const attempts=trace?.enabled?trace.entries().reverse():[];
    const tracedOwners=new Set<string>();
    rendered=turns;disabledLast=controls;const pinned=atBottom(),top=scroll.scrollTop,rows:Message[]=[];
    for(const t of turns){
      const movement=happening(t);
      if(t.input!==null||t.retry&&!t.reply||t.motion?.silent||t.shownAt!==undefined&&!t.reply)rows.push({id:t.id+"-input",owner:t.id,at:t.at,speaker:t.input!==null?"player":"status",text:t.input??"",delivery:movement&&!t.reply?[movement,t.retry?t.delivery:""].filter(Boolean).join(" "):t.undelivered?"未送达 · "+t.undelivered:t.delivery,retry:t.retry,edit:!!t.undelivered,route:t.route,queued:t.queued});
      if(t.reply)rows.push({id:t.id+"-reply",owner:t.id,at:t.reply.at,speaker:"mio",text:t.reply.text,delivery:movement,retry:false});
    }
    rows.sort((a,b)=>a.at-b.at);empty.hidden=!!rows.length;
    const ids=new Set(rows.map(m=>m.id));
    for(const [id,node] of nodes)if(!ids.has(id)){node.remove();nodes.delete(id);modelTraces.delete(id);}
    rows.forEach((m,i)=>{
      let row=nodes.get(m.id);
      if(!row){
        row=element("article","message message-"+m.speaker);row.dataset.messageId=m.id;
        const button=element("button","ui-button retry-conversation","重试");button.type="button";button.onclick=()=>void retry(m.owner);
        const revise=element("button","ui-button edit-conversation","修改");revise.type="button";revise.onclick=()=>edit(m.owner);
        row.append(element("div","message-meta"),element("p","message-text"),element("p","message-delivery"),button,revise);nodes.set(m.id,row);
      }
      const [meta,body,receipt,button,revise]=Array.from(row.children) as [HTMLElement,HTMLElement,HTMLElement,HTMLButtonElement,HTMLButtonElement];
      setText(meta,`${m.speaker==="player"?"你":m.speaker==="mio"?"澪":"交流状态"}　${dateLabel(new Date(m.at).toISOString().slice(0,10))} ${timeLabel(m.at)}`);
      const issue=sending?undefined:m.retry?issueFor(m.route):m.queued?world.game?.voiceIssue(m.route):undefined;
      const delivery=issue?(m.edit?"未送达 · ":"")+voiceBlocked[issue]:m.delivery;
      setText(body,m.text);body.hidden=!m.text;setText(receipt,delivery);receipt.hidden=!delivery;
      setText(button,actionFor(issue));button.hidden=!m.retry&&issue!=="connect"&&issue!=="express";button.disabled=locked;
      revise.hidden=!m.edit;revise.disabled=locked||occupied();
      if(modelDiagnosticsAvailable&&!tracedOwners.has(m.owner)){
        tracedOwners.add(m.owner);
        const records=attempts.filter(entry=>entry.turn===m.owner);
        let modelTrace=modelTraces.get(m.id);
        if(!modelTrace&&records.length){
          modelTrace=createTurnModelDiagnostics();
          modelTraces.set(m.id,modelTrace);
          row.append(modelTrace.node);
        }
        modelTrace?.update(records);
      }
      if(thread.children[i]!==row)thread.insertBefore(row,thread.children[i]??null);
    });
    if(pinned)bottom();else scroll.scrollTop=top;
  }
  // Multiline drafts push the subtitles up, but never resize the camera.
  const stage=footer.parentElement!;
  const draftSize=new ResizeObserver(()=>{
    stage.style.setProperty("--extra-lines",(Math.max(0,(writing?form.offsetHeight-45:input.offsetHeight-41))+about.offsetHeight+failedLine.offsetHeight+notice.offsetHeight)+"px");
  });
  draftSize.observe(form);
  draftSize.observe(input);
  draftSize.observe(about);
  draftSize.observe(failedLine);
  draftSize.observe(notice);
  // A plain utterance owns its own text while in flight. Notes and quoted
  // events stay attached to their original composer until committed.
  let unsent="",batch:string[]=[];
  const skip=footer.querySelector<HTMLButtonElement>("#skip-resend")!;
  skip.onclick=()=>{
    unsent="";draftRoute=input.value?connectedRoute():undefined;resend.hidden=skip.hidden=true;resend.title="";
    updateButtons();input.focus({preventScroll:true});
  };
  input.oninput=()=>{
    if(!unsent){
      resend.hidden=true;
      // A connection change must not redirect words already being composed.
      if(!input.value)draftRoute=undefined;
      else if(!editing)draftRoute??=connectedRoute();
    }
    fit();updateButtons();
  };
  input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();form.requestSubmit();}};
  resend.onclick=()=>{if(unsent)void sendLine(unsent,false,true);else form.requestSubmit();};
  form.onsubmit=async e=>{
    e.preventDefault();const line=input.value.trim();
    if(sending&&line&&!pointedAt&&world.game?.merging){
      if(world.game.appendLine(line)){batch.push(line);input.value="";fit();setText(status,"一起发给澪…");}
      else setText(status,"这一段有点长，等澪回过再发吧。");
      return;
    }
    if(!line||sending||disabled()||draftIssue()||unsent||staleEdit)return;
    const words=writing?requestNote(line):line;
    if(writing&&(!pointedAt||!quotedNote(words)))return;
    const game=world.game,serial=attempt,confirm=confirmFirst?.();
    if(confirm&&(!await confirm||world.game!==game||serial!==attempt||line!==input.value.trim()))return;
    await sendLine(words,false);
  };
  async function sendLine(words:string,quick:boolean,retrying=false){
    if(sending||disabled()||draftIssue()||staleEdit||quick&&editing)return;
    const game=world.game!,before=new Set(game.journal().conversation.map(t=>t.id));
    const selected=quick||retrying?undefined:pointedAt;
    const plain=!quick&&!selected&&!editing;
    if(!quick&&!retrying&&unsent)return;
    const sent=editing||selected?{...editing?{replaces:editing.id}:{},...selected?{paper:writing}:{}}:undefined;
    const route=connectedRoute();
    const serial=++attempt;
    batch=[words];
    sending=true;retryError="";resend.hidden=true;setText(status,"发送中…");
    if(plain&&!retrying){input.value="";fit();}
    if(plain&&!footer.hidden)input.focus({preventScroll:true});
    try{world.activate();const job=world.interact(g=>g.say(words,selected,sent));redraw();await job;}
    catch{/* An exception after recording still belongs to that original turn. */}
    finally{
      if(world.game===game&&serial===attempt){
        words=batch.join("\n");
        const turn=game.journal().conversation.find(t=>!before.has(t.id)&&t.input===words);
        if(turn){
          owner=turn.id;
          if(retrying)unsent="";
          if(selected||editing){input.value="";input.style.height="";pointAt();editing=undefined;}
          if(!quick)draftRoute=input.value?route:undefined;
          setText(status,turn.motion||turn.pauseAt!==undefined?"":turn.delivery);
        }else if(quick)setText(status,"没能送达，请重新选择。");
        else{
          draftRoute=route;
          if(plain){
            if(!input.value&&!pointedAt){input.value=words;fit();unsent="";}
            else unsent=words;
          }
          setText(status,"");resend.hidden=false;
        }
        if(unsent){
          resend.hidden=false;resend.title=unsent;
          setText(resend,"上一句未送达，点击重试");
        }else{resend.title="";setText(resend,"发送失败，点击重试");}
        sending=false;redraw();
      }
    }
  }
  // The fullscreen target (scene or its figure) excludes the workspace footer. Move the same controls
  // (not a duplicate form or a second session) so fullscreen works without losing drafts.
  const home=document.createComment("scene composer");footer.before(home);
  function fullscreen(){
    const figure=document.fullscreenElement;
    if(figure&&scene.contains(figure)){figure.append(bubble,footer,log);}
    else{scene.prepend(bubble);scene.append(log);home.after(footer);}
  }
  document.addEventListener("fullscreenchange",fullscreen);
  function updateButtons(){
    const line=input.value.trim();
    const invalid=writing&&!!line&&!quotedNote(requestNote(line));
    if(writing){
      const size=[...line].length;
      setText(count,invalid?(size>24?"最多 24 个字":/[\r\n]/.test(line)?"只写一行":"去掉里面的引号"):size+" / 24");
      input.setAttribute("aria-invalid",String(invalid));
    }
    const locked=sending||disabled();
    const issue=sending?undefined:draftIssue();
    input.disabled=world.ended||world.catchingUp||sending&&!!(pointedAt||editing);
    retryLine.disabled=locked;retryLine.hidden=!!editing;
    const hasDraft=occupied()&&!editing;
    editLine.disabled=locked||hasDraft;
    setText(editLine,staleEdit?"保留为草稿":editing?"取消修改":"修改");
    editLine.title=hasDraft?"先处理输入框里的草稿，再修改上一句":"";
    const hint=issue??queueIssue;
    notice.hidden=!hint||hint==="busy"||!failedLine.hidden&&!editing;
    if(hint&&!notice.hidden){
      setText(reason,voiceBlocked[hint]);settings.hidden=hint!=="connect"&&hint!=="express";
      setText(settings,actionFor(hint));
    }
    resend.disabled=locked||!!issue||staleEdit;skip.hidden=!unsent||sending;cancel.disabled=sending;
    pencil.hidden=!writing&&!(pointedAt?writable:lastReply);
    pencil.disabled=locked;
    const mayAdd=sending&&!pointedAt&&world.game?.merging;
    send.disabled=locked&&!mayAdd||!!issue||staleEdit||!!unsent||writing&&(!line||invalid);
    const action=mayAdd?"补一句":sending?"发送中":writing?"请她记下":"发送";
    setText(send.querySelector("span")!,action);send.title=action;
  }
  function refresh(active:boolean) {
    const turns=world.game!.journal().conversation;
    if(world.catchingUp||document.hidden)suppress=true;
    const quiet=suppress;
    let fresh:Turns[number]|undefined,freshInput:Turns[number]|undefined;
    if(turns!==previous){
      if(!previous&&!owner){
        const latest=turns.filter(t=>!!t.input).at(-1);
        if(latest?.undelivered||latest?.queued)owner=latest.id;
      }
      const ids=new Set<string>(),inputs=new Set<string>();
      for(const t of turns){
        if(t.input!==null){inputs.add(t.id);if(previous&&!quiet&&!inputIds.has(t.id)&&(!freshInput||t.at>=freshInput.at))freshInput=t;}
        const at=t.reply?.at??t.motion?.at??t.shownAt??t.pauseAt;
        if(at!==undefined){ids.add(t.id);if(previous&&!quiet&&!known.has(t.id)&&at>=(fresh?.reply?.at??fresh?.motion?.at??fresh?.shownAt??fresh?.pauseAt??0))fresh=t;}
      }
      previous=turns;known=ids;inputIds=inputs;
    }
    const currentLine=owner&&!sending?turns.find(t=>t.id===owner):undefined;
    staleEdit=!!editing&&!sending&&!currentLine?.undelivered;
    queueIssue=currentLine?.queued?world.game!.voiceIssue(currentLine.route):undefined;
    failedLine.hidden=!currentLine?.undelivered&&!staleEdit;
    if(currentLine&&!failedLine.hidden){
      const issue=issueFor(currentLine.route);
      failedLine.title=currentLine.undelivered??"";
      setText(failure,staleEdit?"原话已过期":editing?"正在修改":issue?voiceBlocked[issue]:retryError||"未送达");
      setText(retryLine,actionFor(issue));
      setText(original,originalWords(currentLine).text);original.title=original.textContent??"";
      if(bubbleSpeaker==="你")bubbleText="";
    }
    if(active&&!log.open&&freshInput?.input&&!freshInput.undelivered)showBubble("你",freshInput.input);
    if(fresh){
      const movement=happening(fresh);
      const body=fresh.reply?.text??movement;
      if(log.open){if(!atBottom())jump.hidden=false;}
      else{
        if(active){
          showBubble("澪",body,fresh.reply?fresh.id:undefined);
          bubble.toggleAttribute("data-silent",!fresh.reply);
          if(fresh.reply&&movement&&!fresh.until){pose.hidden=false;setText(pose,movement);}
          if(fresh.drawing){bubble.append(drawing(fresh.drawing));bubbleUntil=performance.now()+18000;}
        }
        setUnread(true);
      }
      if(active)setText(announce,movement+(fresh.reply?"澪："+body:""));
    }
    const current=active&&!log.open&&!quiet?world.game!.currentTrial():undefined;
    const retryMove=replay&&replay.id===current?.id?replay:undefined;
    replay=undefined;
    if(current?.reply&&(current.motion||current.invitation)&&current.id!==dismissed){
      const play=current.invitation;
      if(trialId!==current.id||!bubbleText){
        showBubble("澪",current.reply.text,current.id);
        answers.dataset.game=play?.game||"sight";
        answers.setAttribute("aria-label",play?.title??"回答澪");
        if(play)answers.replaceChildren(...play.options.map(o=>option(o.label,o.words)));
        else answers.replaceChildren(...guesses,again,describe);
      }
      trialId=current.id;answers.hidden=false;bubbleUntil=0;
      const visual=!!scene.querySelector("#life-canvas[data-life-ready]");
      again.hidden=describe.hidden=!visual;
      pose.hidden=play?!current.result:visual&&!described;
      setText(pose,pose.hidden?"":happening(current));
      setText(describe,described?"收起描述":"动作描述");
      for(const b of answers.querySelectorAll("button"))b.disabled=sending||disabled();
    }else if(trialId){trialId="";answers.hidden=true;dismiss();}
    if(!world.catchingUp&&!document.hidden)suppress=false;
    if(!active||log.open||world.catchingUp||(bubbleUntil&&performance.now()>=bubbleUntil&&!bubble.matches(":hover,:focus-within"))){bubbleText="";bubbleUntil=0;}
    bubble.setAttribute("aria-label",bubble.hasAttribute("data-silent")?"澪的动作":bubbleSpeaker+"的发言");
    bubble.hidden=!bubbleText;setText(bubble.querySelector("p")!,bubbleText);
    if(owner&&!sending)setText(status,!resend.hidden||queueIssue||staleEdit||currentLine?.undelivered||currentLine?.motion||currentLine?.pauseAt!==undefined?"":currentLine?.delivery??"");
    updateButtons();
    renderLog(turns);
    const shown=retryMove??fresh, at=shown?.reply?.at??shown?.motion?.at;
    const motion=retryMove?.motion?{...retryMove.motion,silent:true}:shown?.motion;
    return active&&!log.open&&!quiet&&at!==undefined?{at,motion}:undefined;
  }
  return {refresh,pointAt,get pointing(){return !!pointedAt;},get paper(){return bubble.hidden?undefined:paper;},reset(){
    dismissed=trialId="";replay=undefined;
    ++attempt;sending=false;retryError="";lastReply=undefined;editing=undefined;draftRoute=undefined;unsent="";batch=[];
    input.value="";input.style.height="";resend.title="";notice.hidden=skip.hidden=true;staleEdit=false;queueIssue=undefined;
    pointAt();
    previous=rendered=undefined;known.clear();inputIds.clear();dismiss();suppress=false;owner="";resend.hidden=failedLine.hidden=true;
    setText(status,"");setText(note,"");setText(announce,"");if(log.open)log.close();nodes.clear();purgeTrace();thread.replaceChildren();jump.hidden=true;
  },suspend(){suppress=true;dismiss();},destroy(){
    draftSize.disconnect();unsubscribeTrace();purgeTrace();document.removeEventListener("fullscreenchange",fullscreen);
  }};
}
