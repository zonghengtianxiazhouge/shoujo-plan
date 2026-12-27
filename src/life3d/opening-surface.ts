import {PCFShadowMap,WebGLRenderer} from "three";
import {townBuffers} from "./walk/contact.ts";
import {townLayout,warmTown} from "./walk/observe.ts";
import {loadCatalog,loadMio,release} from "./assets.ts";
import {idleBuild} from "./idle-build.ts";
import type {LifeStage} from "./stage.ts";

export function sceneSurface(canvas:HTMLCanvasElement){
  const renderer=new WebGLRenderer(townBuffers(canvas));
  renderer.shadowMap.type=PCFShadowMap;
  renderer.shadowMap.enabled=true;
  renderer.info.autoReset=false;
  const gl=renderer.getContext() as WebGL2RenderingContext;
  // The first depth blit saves the unpack state, even though no CPU
  // pixels are involved. Seed Three's state cache with WebGL2 defaults
  // on this new context, before uploads. Otherwise getParameter waits
  // for the entire first frame and blocks input just as the town appears.
  for(const key of [gl.UNPACK_ROW_LENGTH,gl.UNPACK_IMAGE_HEIGHT,gl.UNPACK_SKIP_PIXELS,gl.UNPACK_SKIP_ROWS,gl.UNPACK_SKIP_IMAGES])
    renderer.state.pixelStorei(key,0);
  const info=gl.getExtension("WEBGL_debug_renderer_info");
  const software=info&&/SwiftShader|llvmpipe|Microsoft Basic Render Driver|WARP/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const parallel=!software&&renderer.extensions.has("KHR_parallel_shader_compile");
  return {renderer,gl,software,parallel};
}

// Start independent requests together, including on a direct visit from
// the title. Do not hold the parser and its binary cache through the story.
function loadScene(surface:ReturnType<typeof sceneSurface>,layout?:ReturnType<typeof townLayout>){
  const reads=new AbortController();
  const model=loadMio(reads.signal).then(({scene,animations})=>({scene,animations}));
  const actor=Promise.all([loadCatalog(),model]);
  // A page can remain open after a speculative request has failed. The
  // foreground consumer still receives the original rejection on entry.
  void actor.catch(()=>model.then(gltf=>release(gltf.scene),()=>{}));
  const warm=warmTown(surface.parallel?surface.renderer:undefined,layout,reads);
  return {surface,actor,warm};
}

export type SceneData=ReturnType<typeof loadScene>;
type Assemble=(data:SceneData,next:()=>Promise<void>)=>Promise<LifeStage>;

export function prepareOpening(surface:ReturnType<typeof sceneSurface>){
  const {renderer,gl,parallel}=surface;
  const canvas=renderer.domElement;
  const layout=parallel?townLayout(renderer):undefined;
  let data:SceneData|undefined,stage:ReturnType<typeof idleBuild<LifeStage>>|undefined;
  let owned=true,assembling=false;
  function preload(assemble?:Assemble){
    if(!owned||!parallel)return;
    const input=data??=loadScene(surface,layout);
    // Only after verified entry into the story, never on the title.
    // Nothing is mounted or advanced until the first real observation.
    if(assemble&&typeof requestIdleCallback!=="undefined")stage??=idleBuild(next=>{
      assembling=true;
      return assemble(input,next);
    });
  }
  function claim(){
    if(!owned)throw Error("Opening already consumed");
    owned=false;
  }
  function take(){
    if(stage)throw Error("Opening reserved for observation");
    claim();
    return data??loadScene(surface,layout);
  }
  function takeStage(){
    if(!stage)return;
    claim();
    return stage.take();
  }
  function dispose(){
    if(!owned)return;
    owned=false;
    stage?.dispose();
    if(data){
      data.warm.dispose();
      // Once assembly starts it owns late results and renderer disposal.
      if(assembling)return;
      void data.actor.then(([,gltf])=>release(gltf.scene),()=>{});
    }else layout?.dispose();
    renderer.dispose();
    if(!gl.isContextLost())renderer.forceContextLoss();
  }
  return {canvas,surface,layout,preload,take,takeStage,dispose,get loading(){return !!data;}};
}

export type OpeningSurface=ReturnType<typeof prepareOpening>;
let pending:OpeningSurface|undefined;
let scheduled:(()=>void)|undefined;

export function startScene(canvas:HTMLCanvasElement,opening?:OpeningSurface){
  return opening?opening.take():loadScene(sceneSurface(canvas));
}

export function cancelOpening(){
  scheduled=undefined;
  const unused=pending;
  pending=undefined;
  unused?.dispose();
}

// Let the title paint first. Its only asset is the lighting plan.
// Actual models may start while the player reads the five introductory
// pages, only after verification. No simulation, saves or frame loop.
export function scheduleOpening(phase:"title"|"prologue",assemble?:Assemble){
  if(phase==="title")window.addEventListener("pagehide",cancelOpening,{once:true});
  const start=scheduled=()=>{
    if(scheduled!==start)return;
    scheduled=undefined;
    if(document.hidden||document.querySelector("#life-canvas,#town-walk"))return;
    if(phase==="title"&&!document.querySelector("#town-start:enabled"))return;
    try{
      if(!pending){
        const item=pending=prepareOpening(sceneSurface(document.createElement("canvas")));
        void item.layout?.ready.then(()=>{
          if(pending===item)item.surface.gl.flush();
        },()=>{if(pending===item&&!item.loading)cancelOpening();});
      }
      if(phase==="prologue")pending.preload(assemble);
    }catch{cancelOpening();} // Report failures via the usual foreground path.
  };
  const queue=()=>{if(scheduled===start)window.requestIdleCallback(start);};
  // Context creation competes with the title's initial layout and input.
  // Keep its existing grace interval; a confirmed story has no such delay.
  if(phase==="title")window.setTimeout(queue,400);
  else window.requestAnimationFrame(queue);
}

// Reuse the actual canvas: shader programs belong to its WebGL context.
// A fast click or a lost context uses the ordinary cold-start path.
export function takeOpening(){
  if(pending?.surface.gl.isContextLost())cancelOpening();
  const item=pending;
  pending=undefined;
  scheduled=undefined;
  return item;
}
