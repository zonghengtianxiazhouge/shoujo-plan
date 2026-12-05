import type {PreviewAssets, PreviewCast} from "./preview.ts";
import type {ResolvedActor} from "./types.ts";

type PlayerPortrait = { readonly actor: ResolvedActor; readonly node: HTMLElement; readonly image: HTMLImageElement;
  readonly label: HTMLElement; expression: string; ordinal: number };

/** Static portrait / GLB stills only. Show a name if a role has no working image. */
export function portraitCast(host: HTMLElement, asset: PreviewAssets,
    assetForPose: (actor: string, expression: string) => string | undefined = () => undefined): PreviewCast {
  const nodes = new Map<string, PlayerPortrait>();
  let cast = new Map<string, ResolvedActor>();
  function setImage(current: PlayerPortrait, signal: AbortSignal) {
    if (signal.aborted) return;
    const {actor,image,label}=current;
    const fallback=asset(actor.appearanceKey);
    const key=assetForPose(actor.actorId,current.expression);
    const source=key ? asset(key) ?? fallback : fallback;
    if (image.getAttribute("src")===source && image.complete && image.naturalWidth>0) return;
    const ordinal=++current.ordinal;
    image.hidden=true; label.hidden=false;
    function attempt(uri: string | undefined, isFallback: boolean) {
      if (!uri) return;
      const probe=new Image();
      const relevant=()=>!signal.aborted && nodes.get(actor.actorId)===current && current.ordinal===ordinal;
      probe.onload=()=>{
        if (!relevant()) return;
        image.src=uri; image.hidden=false; label.hidden=true;
      };
      probe.onerror=()=>{
        if (relevant() && !isFallback && fallback!==uri) attempt(fallback,true);
      };
      probe.src=uri;
    }
    attempt(source,source===fallback);
  }
  function clear() {
    for (const {node,image} of nodes.values()) { image.removeAttribute("src"); node.remove(); }
    nodes.clear();
  }
  return {
    clear,
    dispose: clear,
    setRoster(actors) { cast=new Map(actors.map(a=>[a.actorId,a])); },
    setSpeaker(actorId) {
      for (const [id,{node}] of nodes) node.dataset.emphasis = actorId ? id===actorId ? "speaking" : "listening" : "none";
    },
    show(cue,signal) {
      if(signal.aborted) return;
      if(cue.kind==="expression") {
        const prev=nodes.get(cue.actorId);
        if(prev) { prev.expression=cue.expression; setImage(prev,signal); }
        return;
      }
      const stillOn = new Set(cue.actors.filter(p=>p.visible).map(p=>p.actorId));
      for(const [id,{node}] of nodes) if(!stillOn.has(id)){node.remove(); nodes.delete(id);}
      for(const pose of cue.actors) {
        const actor=cast.get(pose.actorId);
        if(!actor || !pose.visible) continue;
        let current=nodes.get(pose.actorId);
        if(!current) {
          const node=document.createElement("div"); node.className="story-cast-slot"; node.dataset.actor=actor.actorId;
          const image=document.createElement("img"); image.className="story-portrait"; image.alt=""; image.draggable=false; image.hidden=true;
          const label=document.createElement("span"); label.className="story-portrait-placeholder"; label.textContent=actor.displayName;
          node.append(image,label); host.append(node);
          current={actor,node,image,label,expression:pose.expression,ordinal:0}; nodes.set(pose.actorId,current);
        }
        current.node.dataset.slot=pose.slot;
        current.node.dataset.emphasis=pose.emphasis;
        current.expression=pose.expression;
        setImage(current,signal);
      }
    },
  };
}
