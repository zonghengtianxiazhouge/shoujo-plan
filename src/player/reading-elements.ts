import { desktopBridge } from "../adapters/desktop-client.ts";

export function element<K extends keyof HTMLElementTagNameMap>(tag:K, className="", text="") {
  const node=document.createElement(tag);node.className=className;if(text)node.textContent=text;return node;
}
export function setText(node:HTMLElement, text:string) { if(node.textContent!==text)node.textContent=text; }
export function pageSection(id:string) {
  const node=element("section","shell-page");node.id="page-"+id;node.tabIndex=-1;return node;
}
export const dateLabel=(value:string)=>{const date=new Date(value+"T00:00:00Z");return `${date.getUTCMonth()+1}月${date.getUTCDate()}日`;};
export const timeLabel=(value:number)=>new Date(value).toISOString().slice(11,16);
export const dayLabel=(value:number)=>dateLabel(new Date(value).toISOString().slice(0,10));
export async function downloadFile(name:string,text:string):Promise<boolean> {
  const desktop=desktopBridge();
  if (desktop) {
    try { return await desktop.exportJson({name,text}); }
    catch { throw new Error("文件未能写入，请检查保存位置。"); }
  }
  const url=URL.createObjectURL(new Blob([text],{type:"application/json"})),a=element("a");
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  return true;
}
