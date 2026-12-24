import { bookmarkBack,bookmarkClue,bookmarkHint,mioPart,rinaPart,type Paper } from "../content/town/moments.ts";
import type { Slip } from "../content/town/notebook.ts";
import { dateText,type Arrangement } from "../content/town/experiences.ts";
import { bookPrice,economy,weekEnvelope } from "../content/town/stock.ts";
import { element } from "./reading-elements.ts";

// A detail of the actual page, not another menu. The unfilled cell is
// deliberately empty: it is not a prediction, a refusal or somebody's task.
export function paperDetail(mode:"reading"|"stage"="reading"){
  const node=element("figure","episode-paper");
  node.hidden=true;
  let displayed:Paper|Slip|Arrangement|undefined;
  function show(paper?:Paper|Slip|Arrangement){
    if(displayed===paper)return;
    displayed=paper;
    node.replaceChildren();
    node.hidden=!paper;
    if(!paper){delete node.dataset.kind;return;}
    node.dataset.kind=typeof paper==="string"?paper:"start" in paper?"date":"ours";
    if(typeof paper==="object"&&"start" in paper){
      const [day,hour]=dateText(paper.start).split(" ");
      const heading=element("figcaption","","");
      heading.append(element("span","date-day",day));
      if(paper.was)heading.append(element("s","",dateText(paper.was).split(" ")[1]));
      heading.append(element("time","",hour));
      const who=paper.who?"和"+paper.who:"";
      const where=element("p","where",paper.where==="澪的公寓"?"在家":paper.where);
      node.append(heading,where,element("p","what",who+paper.what));
    }else if(typeof paper==="object"){
      const first=element("p","first-hand",paper.yourWords);
      first.setAttribute("aria-label","你写的："+paper.yourWords);
      const second=element("p","second-hand",paper.myLine),caption=element("figcaption","","写给下次");
      if(paper.myLine)caption.append(element("span","signed","澪"));
      else second.setAttribute("aria-label","下一行还是空的");
      node.append(caption,first,second);
      if(paper.postscript)node.append(element("p","pencil",paper.postscript));
    }else if(paper==="budget"){
      const line=element("p","sum","（"+economy.offers.lunch!.price+" ＋ "+economy.offers.staples!.price+"）× 7 ＝ ");
      line.append(element("em","",String(weekEnvelope)));
      const book=element("p","deferred","小说　"+bookPrice+" 元");
      book.append(element("span","","下次吧"));
      node.append(element("figcaption","","先留一周的饭钱"),line,book);
    }else if(paper==="bookmark"||paper==="clue"||paper==="folded"){
      const title=paper==="bookmark"?"夹在小说里的便签":paper==="clue"?"问号底下又多了一行":"向里折了一折";
      node.append(element("figcaption","",title),element("p","",bookmarkClue));
      if(paper!=="bookmark"){
        const pause=bookmarkHint.indexOf("，")+1;
        const hint=element("p","pencil",bookmarkHint.slice(0,pause));
        hint.append(element("span","hint-turn",bookmarkHint.slice(pause)));
        node.append(hint);
      }
      if(paper==="folded"&&mode==="reading"){
        // No answer in the live cue, other dates, or the closed page.
        const fold=element("details","bookmark-fold"),turn=element("summary","","翻到背面，看看谜底");
        const answer=element("p","reverse");
        fold.ontoggle=()=>{
          turn.textContent=fold.open?"把书签折回去":"翻到背面，看看谜底";
          answer.textContent=fold.open?bookmarkBack:"";
        };
        fold.append(turn,answer);node.append(fold);
      }
    }else if(paper==="draft"){
      node.append(element("figcaption","","分工草稿"),element("p","","我这边："+mioPart));
    }else{
      const table=element("table");
      for(const [name,text] of [["澪",mioPart],["莉奈",paper==="both"?rinaPart:""]] as const){
        const row=table.insertRow(),head=element("th","",name);
        head.scope="row";row.append(head);
        const cell=row.insertCell();
        if(text)cell.textContent=text;
        else cell.setAttribute("aria-label","空着");
      }
      node.append(element("figcaption","","小组分工表"),table);
    }
  }
  return {node,show};
}
