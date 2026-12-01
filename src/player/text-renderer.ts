import type { Renderer } from "../observation/types.ts";
export function textRenderer(root:HTMLElement):Renderer {
  const place=root.querySelector("#text-place")!, action=root.querySelector("#text-action")!, prose=root.querySelector("#prose")!;
  let last="";
  return {render(o) {
    const key=[o.place,o.people[0].activity,...o.paragraphs].join("|");
    if(key===last) return;
    last=key; place.textContent=o.place; action.textContent=o.people[0].activity;
    prose.replaceChildren(...o.paragraphs.map(line=>{const p=document.createElement("p"); p.textContent=line; return p;}));
  }};
}
