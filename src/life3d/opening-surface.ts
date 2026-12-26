import {PCFShadowMap,WebGLRenderer} from "three";
import {townBuffers} from "./walk/contact.ts";
import {townLayout} from "./walk/observe.ts";

export function sceneSurface(canvas:HTMLCanvasElement){
  const renderer=new WebGLRenderer(townBuffers(canvas));
  renderer.shadowMap.type=PCFShadowMap;
  renderer.shadowMap.enabled=true;
  renderer.info.autoReset=false;
  const gl=renderer.getContext() as WebGL2RenderingContext;
  const info=gl.getExtension("WEBGL_debug_renderer_info");
  const software=info&&/SwiftShader|llvmpipe|Microsoft Basic Render Driver|WARP/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const parallel=!software&&renderer.extensions.has("KHR_parallel_shader_compile");
  return {renderer,gl,software,parallel};
}

function prepare(canvas:HTMLCanvasElement){
  const surface=sceneSurface(canvas);
  const {renderer,gl,parallel}=surface;
  const layout=parallel?townLayout(renderer):undefined;
  function dispose(){
    layout?.dispose();
    renderer.dispose();
    if(!gl.isContextLost())renderer.forceContextLoss();
  }
  return {canvas,surface,layout,dispose};
}

export type OpeningSurface=ReturnType<typeof prepare>;
let pending:OpeningSurface|undefined;
let timer:number|undefined;

export function cancelOpening(){
  window.clearTimeout(timer);
  timer=undefined;
  const unused=pending;
  pending=undefined;
  unused?.dispose();
}

// Windows title only. Let the title paint and handle input first. No
// observer, saves, actors, animation loop or provisional picture here.
export function scheduleOpening(){
  timer=window.setTimeout(()=>{
    window.requestIdleCallback(()=>{
      if(timer===undefined||document.hidden||!document.querySelector("#town-start:enabled")||
         document.querySelector("#life-canvas,#town-walk"))return;
      timer=undefined;
      try{
        const item=pending=prepare(document.createElement("canvas"));
        void item.layout?.ready.then(()=>{
          if(pending===item)item.surface.gl.flush();
        },()=>{if(pending===item)cancelOpening();});
      }catch{cancelOpening();} // Real startup still reports any failure with its normal recovery UI.
    });
  },400);
  window.addEventListener("pagehide",cancelOpening,{once:true});
}

// Reuse the actual canvas: shader programs belong to its WebGL context.
// A fast click or a lost context uses the ordinary cold-start path.
export function takeOpening(){
  if(pending?.surface.gl.isContextLost())cancelOpening();
  const item=pending;
  pending=undefined;
  window.clearTimeout(timer);
  timer=undefined;
  return item;
}
