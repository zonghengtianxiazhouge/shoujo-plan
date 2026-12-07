import {portraitCast} from "../portrait-cast.ts";
import type {PreviewAssets,PreviewCast} from "../preview.ts";
import type {Renderer,ResolvedActor,ResolvedScene,SceneCatalog} from "../types.ts";
import {createGltfPreviewCast,schoolGltfActors,type GltfDiagnostic} from "./gltf.ts";
import {createLive2DPreviewCast,createPinnedActorReader,type CubismAppearance,type CubismDriver} from "./live2d.ts";

type Options={
  readonly portrait:PreviewAssets;
  readonly gltf?:boolean;
  /** Identity supplied by the authorized live observation host only; author previews cannot opt themselves in. */
  readonly resolvedLiveScene?:ResolvedScene;
  readonly live2d?:{readonly driver:CubismDriver;readonly appearances:Readonly<Record<string,CubismAppearance>>;readonly catalog:SceneCatalog};
  readonly diagnostic?:(notice:GltfDiagnostic | {actorId:string;cueId:string;issue:string;detail:string})=>void;
};

/** Opt-in isolated host. The default author file preview intentionally keeps portrait-only. */
export function createNativePreviewCast(host:HTMLElement, options:Options):PreviewCast {
  type Port={readonly layer:HTMLElement;readonly cast:PreviewCast};
  const ports=new Map<Renderer,Port>();
  const assigned=new Map<string,Renderer>();
  let scene:ResolvedScene|undefined, paused=false,reduced=false;
  const close=()=>{
    for(const {layer,cast} of ports.values()){cast.dispose?.();layer.remove();}
    ports.clear();assigned.clear();
  };
  const resource=(key:string)=>scene?.resources.find(e=>e.key===key&&e.purpose==="actor");
  const fallback=(key:string)=>{
    const pin=resource(key);
    if(!pin)return undefined;
    return key.startsWith("content/portraits/")?options.portrait(key)
      :pin.fallbackKey&&resource(pin.fallbackKey)?options.portrait(pin.fallbackKey):undefined;
  };
  return {
    setScene(value){close();scene=value.mode==="preview" || (value.mode==="live" && value===options.resolvedLiveScene)?value:undefined;},
    setRoster(actors) {
      close();
      if(!scene)return;
      const read=createPinnedActorReader(scene.resources);
      const roster=new Map<Renderer,ResolvedActor[]>();
      for(const actor of actors) {
        let kind:Renderer="portrait";
        const key=actor.appearanceKey;
        if(resource(key)) {
          const spec=options.live2d?.appearances;
          const appearance=spec&&Object.hasOwn(spec,key)?spec[key]:undefined;
          if(actor.renderer==="live2d"&&appearance?.modelKey===key&&Object.values(appearance.related).every(k=>resource(k)))kind="live2d";
          if(actor.renderer==="gltf"&&options.gltf&&Object.hasOwn(schoolGltfActors,key))kind="gltf";
        }
        assigned.set(actor.actorId,kind);
        const target=roster.get(kind)??[];
        target.push(actor);roster.set(kind,target);
      }
      const diagnostic=options.diagnostic?{diagnostic:options.diagnostic}:{};
      for(const [kind,list] of roster) {
        const layer=document.createElement("div");
        layer.className="story-native-actor-layer";layer.dataset.renderer=kind;host.append(layer);
        const cast=kind==="gltf"?createGltfPreviewCast(layer,{...diagnostic,loadAsset:read})
          :kind==="live2d"?createLive2DPreviewCast(layer,{...diagnostic,driver:options.live2d!.driver,assets:options.live2d!.appearances,catalog:options.live2d!.catalog,resources:scene.resources,read,fallback})
          :portraitCast(layer,fallback);
        ports.set(kind,{layer,cast});
        cast.setPaused?.(paused);cast.setReducedMotion?.(reduced);cast.setRoster?.(list);
      }
    },
    show(cue,signal) {
      if(signal.aborted)return;
      if(cue.kind==="expression"){
        const kind=assigned.get(cue.actorId);
        if(kind)ports.get(kind)?.cast.show(cue,signal);
      } else {
        for(const [kind,{cast}] of ports)cast.show({...cue,actors:cue.actors.filter(p=>assigned.get(p.actorId)===kind)},signal);
      }
    },
    setSpeaker(actorId){for(const {cast} of ports.values())cast.setSpeaker?.(actorId);},
    setPaused(on){paused=on;for(const {cast} of ports.values())cast.setPaused?.(on);},
    setReducedMotion(on){reduced=on;for(const {cast} of ports.values())cast.setReducedMotion?.(on);},
    clear(){for(const {cast} of ports.values())cast.clear();},
    dispose(){close();scene=undefined;},
  };
}
