import { startPlayer } from "../player/browser.ts";
import { personaTown } from "./persona-v2-town.ts";
import { authorStudy, r24Variants } from "../model/r24-materials.ts";
import type { AuthorMaterials } from "../model/r24-materials.ts";

declare const R24_AUTHOR_MATERIALS:AuthorMaterials;
const voice=new URLSearchParams(location.search).get("voice")??"L-A";
const arm=r24Variants.find(x=>x===voice && x!=="L-E3");
if(!arm)throw Error("尚未开放这个 R2.4 比较组");
const title="少女计划 · R2.4 表达研究 · "+arm;
document.title=title;
const town=personaTown(arm==="L-E0"?"V2+":"V2",true,authorStudy(R24_AUTHOR_MATERIALS,arm));
void startPlayer(page=>{
  const note=document.createElement("p");
  note.className="muted";
  note.textContent="R2.4 表达研究 · "+arm+"。离线对白是程序示例；真人试聊请在设置连接 OpenAI / gpt-6-luna / xhigh。";
  page.prepend(note);
  return {update(){},reset(){},destroy(){note.remove();}};
},{...town,start:(seed,modern)=>town.start(seed,modern,"r24-"+crypto.randomUUID())});
