/* Original bridge only; special imports are resolved from the verified local build input. */
import {CubismFramework} from "@local-cubism/live2dcubismframework.ts";
import {CubismUserModel} from "@local-cubism/model/cubismusermodel.ts";
import {CubismMatrix44} from "@local-cubism/math/cubismmatrix44.ts";
import {CubismWebGLOffscreenManager} from "@local-cubism/rendering/cubismoffscreenmanager.ts";
import {CubismShaderManager_WebGL} from "@local-cubism/rendering/cubismshader_webgl.ts";
import {assertCubismModelFiles} from "../../src/presentation/catalog.ts";
import {assertPinnedCubismAppearance,cubismLocalResource} from "../../src/presentation/actors/live2d.ts";

const shaderRoot="/g1-cubism-local/shaders/"; // No CDN or caller-supplied source URL.
const own=(o,k)=>!!o&&Object.hasOwn(o,k)?o[k]:undefined;
// The isolated four-cast rehearsal has ~42 MiB of MOC input in the main pair.
// R5 documents explicit startup reservation for simultaneous models: growing its
// default 16 MiB after the earlier actor opens can leave its drawn mesh frozen.
const rehearsalCoreHeapBytes = 128 * 1024 * 1024;
const sdkState={pendingOrOpen:0};
async function waitForShaders(gl,signal){
  const shaders=CubismShaderManager_WebGL.getInstance().getShader(gl);
  const until=performance.now()+5000;
  while(!shaders._isShaderLoaded){
    signal.throwIfAborted();
    if(performance.now()>until)throw Error("本地 Cubism 着色器未装载；核对固定资源路径");
    await new Promise(r=>setTimeout(r,16));
  }
}
class LocalActor extends CubismUserModel {
  constructor(gl,canvas){super();this.gl=gl;this.canvas=canvas;this.textures=[];this.motions=new Map();this.expressions=new Map();
    this.activeExpression=null;this.closed=false;this.reduced=false;}
  async prepare(spec,settings,bytesFor,signal){
    const f=settings.FileReferences;
    const getIds=name=>((settings.Groups??[]).find(g=>g.Target==="Parameter"&&g.Name===name)?.Ids??[])
      .map(id=>CubismFramework.getIdManager().getId(id));
    const blink=getIds("EyeBlink"), lip=getIds("LipSync");
    const moc=bytesFor(f.Moc);
    this.loadModel(moc,true);
    if(!this.getModel())throw Error("Cubism 拒绝模型数据");
    const {canvas,gl}=this;
    this.createRenderer(canvas.width,canvas.height);
    const renderer=this.getRenderer();renderer.startUp(gl);renderer.setIsPremultipliedAlpha(true);
    for(const [i,ref] of f.Textures.entries()){
      const bytes=bytesFor(ref);
      const bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}),{premultiplyAlpha:"premultiply"});
      try{
        signal.throwIfAborted();const t=gl.createTexture();if(!t)throw Error("无法创建 Live2D 纹理");
        this.textures.push(t);gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D,null);renderer.bindTexture(i,t);
      }finally{bitmap.close();}
    }
    if(f.Physics){const p=bytesFor(f.Physics);this.loadPhysics(p,p.byteLength);}
    if(f.Pose){const p=bytesFor(f.Pose);this.loadPose(p,p.byteLength);}
    for(const name of new Set(Object.values(spec.expressionNames))){
      if(name===null)continue;
      const entry=(f.Expressions??[]).find(e=>e.Name===name);if(!entry)throw Error("清单缺少表情："+name);
      const b=bytesFor(entry.File), exp=this.loadExpression(b,b.byteLength,name);
      if(!exp)throw Error("Cubism 拒绝表情："+name);
      this.expressions.set(name,exp);
    }
    for(const [name,{group,index}] of Object.entries(spec.motions)){
      const entry=own(f.Motions,group)?.[index];if(!entry)throw Error("清单缺少动作："+name);
      const b=bytesFor(entry.File);
      const motion=this.loadMotion(b,b.byteLength,name,undefined,undefined,undefined,undefined,undefined,true);
      if(!motion)throw Error("Cubism 拒绝动作："+name);
      motion.setLoop(false);motion.setEffectIds(blink,lip);
      this.motions.set(name,motion);
    }
    // Scope decorative timing to this actor, not world time/RNG. Different actors do not blink in unison.
    this.restPhase=Array.from(spec.modelKey).reduce((sum,c)=>(sum*31+c.codePointAt(0))>>>0,17)%997/997;
    this.poseTime=0;this.nextBlink=2+2*this.restPhase;this.blinkCount=0;
    this.idleBlink=spec.idleBlink&&this.motions.get(spec.idleBlink);
    // Check the actual parameter array, not getParameterIndex (which can create a virtual ID).
    const model=this.getModel();
    // Pinned Framework 5-r.5 returns a primitive string, not the old csmString wrapper.
    const indices=new Map(Array.from({length:model.getParameterCount()},(_,i)=>[model.getParameterId(i).getString(),i]));
    // Jaw aperture is separate from the expressive mouth form. Clamp it after every layer
    // for the no-voice preview, including motions that contain authored speaking cues.
    // Do not mutate source expressions, frames, or the rig used in manual authoring.
    if(spec.unvoiced)this.unvoicedJawIndex=indices.get("ParamMouthOpenY");
    this.restParameters=new Map();
    for(const [name,value] of Object.entries(spec.restParameters??{})){
      const index=indices.get(name);
      if(index===undefined||!Number.isFinite(value)||value<model.getParameterMinimumValue(index)||value>model.getParameterMaximumValue(index))throw Error("待机姿态不属于真实模型或超出范围："+name);
      this.restParameters.set(index,value);model.setParameterValueByIndex(index,value);
    }
    if(this.restParameters.size)model.saveParameters();
    if(spec.idleBreath)this.breathIndex=indices.get("ParamBreath");
    const pos=spec.position??{x:0,y:0,height:1.78};
    this.getModelMatrix().setHeight(pos.height);this.getModelMatrix().setPosition(pos.x,pos.y);
    renderer.loadShaders(shaderRoot);await waitForShaders(gl,signal);
  }
  setReducedMotion(on){
    if(this.reduced===on)return;
    this.reduced=on;
    if(on){
      this._motionManager.stopAllMotions();
      const model=this.getModel();
      // Do not freeze halfway through a blink or leave a half-raised hand in the neutral reading view.
      for(let i=0;i<model.getParameterCount();i++)model.setParameterValueByIndex(i,this.restParameters.get(i)??model.getParameterDefaultValue(i));
      model.saveParameters();
      this.expressionPaint=true;
    }
  }
  setExpression(name){
    if(name===this.activeExpression)return true;
    const exp=name!==null?this.expressions.get(name):null;
    if(name!==null&&!exp)return false;
    this._expressionManager.stopAllMotions();this.activeExpression=name;
    if(exp)this._expressionManager.startMotion(exp,false);
    this.expressionPaint=true;
    return true;
  }
  playMotion(name){
    const motion=this.motions.get(name);
    if(!motion)return false;
    if(!this.reduced)this._motionManager.startMotionPriority(motion,false,3);
    return true;
  }
  frame(dt){
    const {gl,canvas}=this;
    if(this.closed)return;
    if(gl.isContextLost())throw Error("Live2D GPU 图层丢失");
    const model=this.getModel(), renderer=this.getRenderer();
    const delta=this.reduced?0:dt;
    this.poseTime+=delta;
    if(delta&&this.idleBlink&&this.poseTime>=this.nextBlink&&this._motionManager.isFinished()){
      this._motionManager.startMotionPriority(this.idleBlink,false,1);
      this.nextBlink=this.poseTime+3.2+1.9*((this.restPhase+.381966*++this.blinkCount)%1);
    }
    model.loadParameters();this._motionManager.updateMotion(model,delta);model.saveParameters();
    if(!this.reduced&&this.breathIndex!==undefined)
      model.setParameterValueByIndex(this.breathIndex,.23+.21*Math.sin(1.63*this.poseTime+6.28*this.restPhase));

    if(this.reduced&&this.expressionPaint){this._expressionManager.updateMotion(model,0);this._expressionManager.updateMotion(model,.32);}
    else this._expressionManager.updateMotion(model,delta);
    this.expressionPaint=false;
    this._physics?.evaluate(model,delta);this._pose?.updateParameters(model,delta);
    if(this.unvoicedJawIndex!==undefined)model.setParameterValueByIndex(this.unvoicedJawIndex,0);
    model.update();
    const projection=new CubismMatrix44();
    const aspect=canvas.width/canvas.height;
    projection.scale(Math.min(1,1/aspect),Math.min(1,aspect));
    projection.multiplyByMatrix(this.getModelMatrix());renderer.setMvpMatrix(projection);
    renderer.setRenderState(null,[0,0,canvas.width,canvas.height]);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    const offscreen=CubismWebGLOffscreenManager.getInstance();
    offscreen.beginFrameProcess(gl);
    try{renderer.drawModel(shaderRoot);}
    finally{offscreen.endFrameProcess(gl);offscreen.releaseStaleRenderTextures(gl);}
    const code=gl.getError();if(code!==gl.NO_ERROR)throw Error("Cubism WebGL 绘制失败："+code);
  }
  close(){
    if(this.closed)return;
    this.closed=true;
    const gl=this.gl;
    this._motionManager?.stopAllMotions();this._expressionManager?.stopAllMotions();
    for(const motion of this.motions.values())motion.release();
    for(const expression of this.expressions.values())expression.release();
    this.motions.clear();this.expressions.clear();this.release();
    for(const texture of this.textures)gl.deleteTexture(texture);
    this.textures.length=0;
    CubismWebGLOffscreenManager.getInstance().removeContext(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    // Each actor owns its own canvas/context; do not release another actor's shaders.
    const manager=CubismShaderManager_WebGL.getInstance();
    manager.getShader(gl)?.release();
    // 5-r.5 has no public per-GL unregister method for its shader Map. This
    // member is verified by the locked SDK source; never adapt a different SDK silently.
    manager._shaderMap.delete(gl);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    if(--sdkState.pendingOrOpen===0){CubismFramework.dispose();CubismFramework.cleanUp();}
  }
}
export const cubismR5Driver={
  async open(canvas,spec,read,signal,scope){
    signal.throwIfAborted();
    if(!globalThis.Live2DCubismCore)throw Error("缺少私有官方 Cubism Web R5 Core");
    const appearance=assertPinnedCubismAppearance(spec,scope);
    const load=async key=>{signal.throwIfAborted();const data=await read(key,signal);signal.throwIfAborted();return data;};
    const settings=JSON.parse(new TextDecoder().decode(await load(spec.modelKey)));
    assertCubismModelFiles(scope.catalog,appearance.appearanceKey,settings);
    const f=settings.FileReferences;
    if(f.Textures.length>16)throw Error("单个预览演员最多 16 张纹理");
    const used=new Set([f.Moc,...f.Textures,f.Physics,f.Pose].filter(Boolean));
    for(const name of new Set(Object.values(spec.expressionNames))){
      if(name===null)continue;
      const entry=(f.Expressions??[]).find(e=>e.Name===name);if(!entry)throw Error("清单缺少表情："+name);
      used.add(entry.File);
    }
    for(const [name,{group,index}] of Object.entries(spec.motions)){
      const entry=own(f.Motions,group)?.[index];if(!entry)throw Error("清单缺少动作："+name);
      used.add(entry.File);
    }
    const keepKeys=new Set([...used].map(ref=>cubismLocalResource(spec,ref))), keep=new Map();
    // Verify every file pinned by the actual Model3, including unused metadata and alternative clips.
    // Only bytes this preview uses survive the loop. A missing dependency fails before WebGL or Core initialization.
    for(const key of appearance.relatedKeys){
      const bytes=await load(key);if(keepKeys.has(key))keep.set(key,bytes);
    }
    const bytesFor=ref=>keep.get(cubismLocalResource(spec,ref));
    signal.throwIfAborted();
    const gl=canvas.getContext("webgl2",{alpha:true,antialias:true});
    if(!gl)throw Error("Live2D R5 需要 WebGL2");
    if(sdkState.pendingOrOpen===0){
      if(!CubismFramework.startUp())throw Error("Cubism Framework 初始化失败");
      CubismFramework.initialize(rehearsalCoreHeapBytes);
    }
    ++sdkState.pendingOrOpen;
    const actor=new LocalActor(gl,canvas);
    try{await actor.prepare(spec,settings,bytesFor,signal);signal.throwIfAborted();return actor;}
    catch(error){actor.close();throw error;}
  },
};

// Pull-only verification of the exact-version registries; no asset names or model data.
export function inspectR5PreviewResources(){
  return {
    pendingOrOpen:sdkState.pendingOrOpen,
    shaderContexts:CubismShaderManager_WebGL.getInstance()._shaderMap.size,
    offscreenContexts:CubismWebGLOffscreenManager.getInstance()._contextManagers?.size??0,
  };
}
