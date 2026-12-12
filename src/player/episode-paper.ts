import { bookmarkClue,mioPart,rinaPart,type Paper } from "../content/town/moments.ts";
import { element } from "./reading-elements.ts";

// A detail of the actual page, not another menu. The unfilled cell is
// deliberately empty: it is not a prediction, a refusal or somebody's task.
export function paperDetail(){
  const node=element("figure","episode-paper");
  node.hidden=true;
  function show(kind?:Paper){
    if(node.dataset.kind===kind)return;
    node.replaceChildren();
    node.hidden=!kind;
    if(!kind){delete node.dataset.kind;return;}
    node.dataset.kind=kind;
    if(kind==="bookmark"){
      node.append(element("figcaption","","夹在小说里的便签"),element("p","",bookmarkClue));
    }else if(kind==="draft"){
      node.append(element("figcaption","","分工草稿"),element("p","","我这边："+mioPart));
    }else{
      const table=element("table");
      for(const [name,text] of [["澪",mioPart],["莉奈",kind==="both"?rinaPart:""]] as const){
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
