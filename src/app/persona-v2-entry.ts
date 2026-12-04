import { startPlayer } from "../player/browser.ts";
import { personaTown } from "./persona-v2-town.ts";
import { voiceVariants } from "../model/full-persona.ts";

const query=new URLSearchParams(location.search);
const requested=query.get("voice") ?? "V2";
const variant=voiceVariants.find(v=>v===requested);
if(!variant)throw Error("未登记的人格卡试验组");
document.title="少女计划 · R2.3 人格卡试验 · "+variant;
const town=personaTown(variant,query.get("evaluation")==="matched");
void startPlayer(page=>{
  const label=document.createElement("p");
  label.className="muted";
  label.textContent="R2.3 人格卡试验 · "+variant;
  page.prepend(label);
  return {update(){},reset(){},destroy(){label.remove();}};
},{...town,start:(seed,modern)=>town.start(seed,modern,"r23-"+crypto.randomUUID())});
