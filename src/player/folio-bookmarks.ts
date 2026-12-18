import { element } from "./reading-elements.ts";
import { sceneRoutes, type LeafRoute } from "./scene-frame.ts";

const captions:Record<LeafRoute,string>={town:"地图",diary:"日记",scrapbook:"手账",archive:"档案",power:"权能",settings:"设置"};

/** One row, in the same order and with the same permissions as the menu.
 * Power has a separate native dialog, not a second set of bookmarks. */
export function createBookmarks(leaves:HTMLButtonElement[],go:(route:LeafRoute)=>void){
  const row=element("div","folio-bookmarks");
  row.setAttribute("role","group");row.setAttribute("aria-label","切换页面");
  const items=leaves.map(leaf=>{
    const route=leaf.dataset.leaf as LeafRoute;
    const tab=element("button","",captions[route]);
    tab.type="button";tab.dataset.bookmark=route;tab.title=sceneRoutes[route];
    tab.onclick=()=>{if(!leaf.hidden&&!leaf.disabled&&route!==current)go(route);};
    return {route,leaf,tab};
  });
  let current:LeafRoute|undefined;
  function step(direction:number){
    const available=items.filter(({leaf})=>!leaf.hidden&&!leaf.disabled);
    const at=available.findIndex(item=>item.route===current);
    if(at>=0&&available.length>1)available[(at+direction+available.length)%available.length]!.tab.click();
  }
  function arrow(key:string,dir:number){
    const b=element("button","bookmark-step");
    b.type="button";b.append(element("kbd","",key));
    b.title=(dir<0?"上一个":"下一个")+"书签（"+key+"）";
    b.setAttribute("aria-label",b.title);b.setAttribute("aria-keyshortcuts",key);
    b.onclick=()=>step(dir);
    return b;
  }
  row.append(arrow("Q",-1),...items.map(item=>item.tab),arrow("E",1));
  function sync(unread:boolean){
    let visible=0;
    for(const {leaf,tab,route} of items){
      const hidden=leaf.hidden||leaf.disabled;
      if(tab.hidden!==hidden)tab.hidden=hidden;
      if(!hidden)visible++;
      if(route==="diary"&&tab.hasAttribute("data-unread")!==unread){
        tab.toggleAttribute("data-unread",unread);
        if(unread)tab.setAttribute("aria-label","日记，有新日记");
        else tab.removeAttribute("aria-label");
      }
    }
    if(row.hidden!==(visible<2))row.hidden=visible<2;
  }
  function select(panel:HTMLDialogElement,route:LeafRoute,turning:boolean){
    const index=(id:LeafRoute)=>items.findIndex(item=>item.route===id);
    if(turning&&current)panel.dataset.turn=index(route)>index(current)?"next":"prev";
    else delete panel.dataset.turn;
    current=route;
    if(!panel.contains(row))panel.querySelector(".edge-bar nav")!.before(row);
    for(const item of items){
      const selected=item.route===route;
      item.leaf.toggleAttribute("data-ribbon",selected);
      if(selected)item.tab.setAttribute("aria-current","page");
      else item.tab.removeAttribute("aria-current");
    }
  }
  return {select,sync,step};
}
