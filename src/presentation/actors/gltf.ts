// Isolated authored scene playback. Reuses existing GLB assets, not daily-world choreography.
import {
  ACESFilmicToneMapping, AnimationMixer, Color, DirectionalLight, Group, HemisphereLight, LoadingManager,
  LoopOnce, LoopRepeat, Mesh, OrthographicCamera, Scene, SkinnedMesh, SRGBColorSpace, Texture, WebGLRenderer,
  type AnimationAction, type AnimationClip, type BufferGeometry, type Material, type Object3D, type Skeleton,
} from "three";
import {GLTFLoader, type GLTF} from "three/addons/loaders/GLTFLoader.js";
import {fetchGameAsset, gameAssetURL} from "../../adapters/game-assets.ts";
import type {PreviewCast} from "../preview.ts";
import type {ActorPose, ResolvedActor, ResolvedCommand} from "../types.ts";

type StageCue = Extract<ResolvedCommand, {kind:"stage"}>;
type FaceKey = "Smile" | "Tired" | "Sad" | "Surprise" | "Upset";
type Motion = string | {readonly clip:string; readonly once:true};
export type GltfActorSpec = {
  /** Approved resource key, never a URL or a filesystem path. */
  readonly assetKey: string;
  readonly idle: string;
  readonly speaking: string;
  readonly listening: string;
  readonly closeY: number;
  readonly expressions: Readonly<Record<string, FaceKey | null>>;
  readonly motions: Readonly<Record<string, Motion>>;
};
const neutral = {neutral:null, calm:null, standing:null};
export const schoolGltfActors: Readonly<Record<string, GltfActorSpec>> = Object.freeze({
  "life3d/mio.glb": {
    assetKey:"life3d/mio.glb", idle:"stand", speaking:"talk", listening:"listen", closeY:1.08,
    expressions:{...neutral, relieved:"Smile", worried:"Sad", firm:"Upset", surprised:"Surprise", awkward:"Tired",
      smile:"Smile", tired:"Tired", sad:"Sad", surprise:"Surprise", upset:"Upset"},
    motions:{standing:"stand", idle:"stand", stand:"stand", talk:"talk", listen:"listen", wave:{clip:"wave",once:true},
      small_nod:{clip:"listen__agree",once:true}, look_away:{clip:"gaze__scan",once:true},
      explain_small:{clip:"talk__explain",once:true}},
  },
  "life3d/characters/rina/rigged.glb": {
    assetKey:"life3d/characters/rina/rigged.glb", idle:"idle", speaking:"talk", listening:"listen", closeY:1.28,
    // There are skirt/leg shapes but no facial morphs. Non-neutral face cues produce a diagnostic.
    expressions:neutral,
    motions:{standing:"stand", idle:"idle", stand:"stand", talk:"talk", listen:"listen", wave:{clip:"wave",once:true},
      look_away:{clip:"gaze",once:true}, explain_small:{clip:"talk",once:true}},
  },
});
const faceKeys = ["Smile","Tired","Sad","Surprise","Upset"] as const;
const mouthKeys = ["MouthA","MouthI","MouthU","MouthE","MouthO"] as const;
const slotFactor = {left:-1, center:0, right:1} as const;
const own = <T>(record:Readonly<Record<string,T>>, key:string):T|undefined =>
  Object.hasOwn(record,key) ? record[key] : undefined;

export type GltfDiagnostic = {readonly actorId?:string; readonly cueId?:string; readonly code:
  "webgl-unavailable"|"webgl-lost"|"actor-unregistered"|"load-failed"|"expression-unavailable"|"motion-unavailable"; readonly detail:string};
type Options = {
  readonly actorSpecs?: Readonly<Record<string,GltfActorSpec>>;
  readonly diagnostic?: (notice:GltfDiagnostic)=>void;
  /** For an isolated host that already verifies resources; receives an approved key only. */
  readonly loadAsset?: (key:string, signal:AbortSignal)=>Promise<ArrayBuffer>;
  readonly pixelRatio?: number;
};
type Actor = {
  actor:ResolvedActor; spec:GltfActorSpec|undefined; pose:ActorPose; label:HTMLElement; abort:AbortController;
  cueId:string; previousActionCue?:string; model?:Model|undefined; failed?:boolean;
};
type Model = {
  group:Group; data:GLTF; mixer:AnimationMixer; clips:Map<string,AnimationClip>;
  face:Mesh[]; bones:Object3D[]; colors:{material:Material & {color:Color}; color:Color}[];
  expression:FaceKey|null; active?:AnimationAction; fading?:AnimationAction|undefined; fadeRemaining:number;
  finished:(e:{action:AnimationAction})=>void; time:number;
};
type Inventory = {geometries:Set<BufferGeometry>; materials:Set<Material>; textures:Set<Texture>; skeletons:Set<Skeleton>; images:Set<ImageBitmap>};

const colorMaterial = (m:Material):m is Material & {color:Color} =>
  "color" in m && m.color instanceof Color;
function inventory(data:GLTF):Inventory {
  const geometries=new Set<BufferGeometry>(), materials=new Set<Material>(), textures=new Set<Texture>(),
    skeletons=new Set<Skeleton>(), images=new Set<ImageBitmap>();
  for (const root of new Set(data.scenes)) root.traverse(node=>{
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    if (node instanceof SkinnedMesh) skeletons.add(node.skeleton);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (materials.has(material)) continue;
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) {
        textures.add(value);
        if (typeof ImageBitmap !== "undefined" && value.image instanceof ImageBitmap) images.add(value.image);
      }
    }
  });
  return {geometries,materials,textures,skeletons,images};
}
function release(data:GLTF) {
  const i=inventory(data);
  i.geometries.forEach(g=>g.dispose()); i.materials.forEach(m=>m.dispose());
  i.skeletons.forEach(s=>s.dispose()); i.textures.forEach(t=>t.dispose()); i.images.forEach(b=>b.close());
  return {geometries:i.geometries.size,materials:i.materials.size,textures:i.textures.size,skeletons:i.skeletons.size,images:i.images.size};
}
function setFace(model:Model, dt:number, reduced:boolean) {
  const p=model.time%4.8;
  const blink=reduced ? 0 : Math.max(0,Math.min(1,(p-4.25)/.065,(4.48-p)/.12));
  const ease=reduced||!dt ? 1 : 1-Math.exp(-12*dt);
  for (const mesh of model.face) {
    const indices=mesh.morphTargetDictionary!, weights=mesh.morphTargetInfluences!;
    function write(name:string, value:number, immediate=false) {
      const index=own(indices,name);
      if (index!==undefined) weights[index]=immediate ? value : weights[index]!+(value-weights[index]!)*ease;
    }
    for (const k of faceKeys) write(k,k===model.expression ? (k==="Smile"?.72:.68) : 0);
    write("BlinkL",blink,true); write("BlinkR",blink,true);
    // Motion clips are body poses; neither dialogue nor typewriter drives any mouth key.
    for (const k of mouthKeys) write(k,0,true);
  }
}
function mustBeEmbeddedGlb(bytes:ArrayBuffer) {
  const view=new DataView(bytes);
  if (view.byteLength<24 || view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 ||
      view.getUint32(8,true)!==view.byteLength || view.getUint32(16,true)!==0x4e4f534a) {
    throw Error("不是完整 GLB v2；不能把 Git LFS 指针当作模型");
  }
  const jsonLength=view.getUint32(12,true);
  if (!jsonLength || jsonLength>view.byteLength-20) throw Error("GLB 的 JSON 头长度无效");
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,jsonLength)));
  for (const field of ["buffers","images"]) {
    if (json[field]===undefined) continue;
    if (!Array.isArray(json[field]) || json[field].some((entry:object|null)=>!entry||typeof entry!=="object"||Object.hasOwn(entry,"uri"))) {
      throw Error("演出 GLB 只允许内嵌缓冲区及纹理");
    }
  }
}
async function readApprovedAsset(key:string, signal:AbortSignal):Promise<ArrayBuffer> {
  signal.throwIfAborted();
  const response=location.protocol==="file:" ? await fetchGameAsset(key) : await fetch(gameAssetURL(key),{signal});
  if (!response.ok) throw Error(`资源未能读取（${response.status}）`);
  return await response.arrayBuffer();
}
async function loadGltf(key:string, read:NonNullable<Options["loadAsset"]>, signal:AbortSignal) {
  // Validate even when the host provides byte reads; the caller cannot interpret this as an arbitrary path.
  gameAssetURL(key);
  const bytes=await read(key,signal);
  signal.throwIfAborted();
  mustBeEmbeddedGlb(bytes);
  const manager=new LoadingManager();
  // GLTFLoader creates blob URLs itself for embedded binary textures. No other fetch is allowed.
  manager.setURLModifier(url=>{
    if (url.startsWith("blob:")) return url;
    throw Error("演出模型不得加载外部依赖");
  });
  return new GLTFLoader(manager).parseAsync(bytes,"");
}

export function createGltfPreviewCast(host:HTMLElement, options:Options={}) {
  const actorSpecs=options.actorSpecs??schoolGltfActors, read=options.loadAsset??readApprovedAsset;
  const actors=new Map<string,Actor>(), diagnostics=new Set<string>();
  const canvas=document.createElement("canvas"); canvas.className="story-gltf-canvas"; canvas.setAttribute("aria-hidden","true");
  Object.assign(canvas.style,{display:"block",width:"100%",height:"100%",pointerEvents:"none"});
  let disposed=false, contextLost=false, paused=false, reduced=false, frame=0, last=0, frames=0;
  let width=0,height=0, framing:StageCue["framing"]="medium", speaker:string|null|undefined;
  let roster=new Map<string,ResolvedActor>(), scope:AbortSignal|undefined;
  let released={geometries:0,materials:0,textures:0,skeletons:0,images:0};
  const scene=new Scene(), camera=new OrthographicCamera(-1,1,1,-1,.01,30);
  let renderer:WebGLRenderer|undefined;
  const emit=(notice:GltfDiagnostic)=>{
    const key=JSON.stringify(notice);
    if (diagnostics.has(key)) return;
    diagnostics.add(key);
    options.diagnostic?.(notice);
  };
  try {
    renderer=new WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"high-performance"});
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=SRGBColorSpace;
    renderer.toneMapping=ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.08;
    host.append(canvas);
  } catch {
    emit({code:"webgl-unavailable",detail:"本机未能创建 3D 画面，保留人物姓名和对白。"});
  }
  scene.add(new HemisphereLight(0xfff6e8,0x858a9a,2.5));
  for (const [color,intensity,x,y,z] of [[0xfff6ed,2.5,-2.8,4,5],[0xd9e9ff,.9,3,2,3],[0xdceaff,1.2,0,3,-2]] as const) {
    const light=new DirectionalLight(color,intensity); light.position.set(x,y,z); scene.add(light);
  }

  function report(actor:Actor,code:GltfDiagnostic["code"],detail:string) {
    emit({actorId:actor.actor.actorId,cueId:actor.cueId,code,detail});
  }
  function releaseData(data:GLTF) {
    const count=release(data);
    released={geometries:released.geometries+count.geometries,materials:released.materials+count.materials,
      textures:released.textures+count.textures,skeletons:released.skeletons+count.skeletons,images:released.images+count.images};
  }
  const canAnimate=()=>!!renderer&&!disposed&&!contextLost&&!paused&&!reduced&&!document.hidden&&[...actors.values()].some(a=>!!a.model);
  function stopFrame() { if (frame) cancelAnimationFrame(frame); frame=0; last=0; }
  function tick(now:number) {
    frame=0;
    if (!canAnimate()) {last=0; return;}
    const dt=last ? Math.min((now-last)/1000,.05) : 0;
    last=now; render(dt);
    if (canAnimate()) frame=requestAnimationFrame(tick);
  }
  function refresh() {
    if (canAnimate()) { if (!frame) frame=requestAnimationFrame(tick); }
    else stopFrame();
    render(0);
  }
  function render(dt:number) {
    if (!renderer||disposed||contextLost||!width||!height) return;
    const aspect=width/height;
    const targeted=framing==="close-left" ? "left" : framing==="close-right" ? "right" : undefined;
    const entries=[...actors.values()];
    const focus=targeted ? entries.find(a=>a.pose.slot===targeted) : undefined;
    // In portrait a two-shot needs room for both faces and their outer shoulders.
    // Keep the authored close-ups independent of this minimum width.
    const pair=!targeted&&entries.length===2&&entries.every(a=>a.pose.slot!=="center");
    const fit=Math.max(.85,Math.min(1,aspect/1.6));
    const spacing=Math.min(.65,Math.max(pair ? .26 : .32,aspect*.39));
    const x=focus ? spacing*slotFactor[focus.pose.slot]*.94 : 0;
    const y=focus?.spec?.closeY ?? 1.02;
    const h=(focus?1.08:framing==="wide"?1.64:1.42)/(pair ? Math.min(fit,aspect*1.4) : fit);
    camera.left=-h*aspect/2; camera.right=-camera.left; camera.top=h/2; camera.bottom=-camera.top;
    camera.position.set(x,y,5); camera.lookAt(x,y,0); camera.updateProjectionMatrix();
    for (const actor of entries) if (actor.model) {
      const m=actor.model;
      m.group.position.x=spacing*slotFactor[actor.pose.slot];
      m.group.rotation.y=actor.pose.facing==="left" ? -.19 : actor.pose.facing==="right" ? .19 : 0;
      const emphasis = speaker===undefined ? actor.pose.emphasis : speaker===null ? "none" : speaker===actor.actor.actorId ? "speaking" : "listening";
      for (const {material,color} of m.colors) material.color.copy(color).multiplyScalar(emphasis==="listening"?.86:1);
      m.time+=dt;
      if (m.fading) {
        m.fadeRemaining-=dt;
        if (m.fadeRemaining<=0) {m.fading.stop();m.fading=undefined;}
      }
      m.mixer.update(dt); setFace(m,dt,reduced);
    }
    renderer.render(scene,camera); ++frames;
  }
  function resize() {
    const w=host.clientWidth, h=host.clientHeight;
    if (w===width&&h===height) return;
    width=w;height=h;
    if (w&&h) {
      renderer?.setPixelRatio(Math.min(1.6,Math.max(1,options.pixelRatio??window.devicePixelRatio??1)));
      renderer?.setSize(w,h,false);
    }
    render(0);
  }
  function removeModel(a:Actor) {
    const model=a.model;
    if (!model) return;
    a.model=undefined;
    model.mixer.removeEventListener("finished",model.finished);
    model.mixer.stopAllAction(); model.mixer.uncacheRoot(model.data.scene);
    scene.remove(model.group); releaseData(model.data);
  }
  function removeActor(a:Actor) {a.abort.abort();removeModel(a);a.label.remove();}
  function clear() {
    scope?.removeEventListener("abort",clear); scope=undefined;
    for (const a of actors.values()) removeActor(a);
    stopFrame(); actors.clear(); diagnostics.clear(); speaker=undefined; framing="medium";
    render(0);
  }
  function contextFailure() {
    if (disposed) return;
    contextLost=true;
    stopFrame();
    for (const a of actors.values()) { a.abort.abort(); removeModel(a); a.label.hidden=false; }
    emit({code:"webgl-lost",detail:"三维画面已中断；仍可阅读。"});
  }
  canvas.addEventListener("webglcontextlost",contextFailure);
  document.addEventListener("visibilitychange",refresh);
  const observer=new ResizeObserver(resize); observer.observe(host);

  function baseClip(a:Actor) {
    const s=a.spec!;
    const emphasis=speaker===undefined ? a.pose.emphasis : speaker===null ? "none" : speaker===a.actor.actorId ? "speaking" : "listening";
    return emphasis==="speaking"?s.speaking:emphasis==="listening"?s.listening:s.idle;
  }
  function select(a:Actor, name:string, once=false, restart=false) {
    const m=a.model!;
    const clip=m.clips.get(name);
    if (!clip) return false;
    const action=m.mixer.clipAction(clip);
    const old=m.active;
    if (old===action&&!restart) return true;
    if (m.fading&&m.fading!==action) m.fading.stop();
    m.fading=undefined;
    action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    action.clampWhenFinished=once;
    action.setLoop(once?LoopOnce:LoopRepeat,once?1:Infinity);
    action.play();
    if (old&&old!==action) {
      if (reduced) old.stop();
      else { old.crossFadeTo(action,.22,false);m.fading=old;m.fadeRemaining=.23; }
    }
    m.active=action;
    return true;
  }
  function apply(a:Actor, reason:"cue"|"speaker") {
    const m=a.model;
    if (!m) return;
    const expr=own(a.spec!.expressions,a.pose.expression);
    m.expression=expr??null;
    if (expr===undefined || expr!==null&&!m.face.some(f=>own(f.morphTargetDictionary!,expr)!==undefined)) {
      m.expression=null;report(a,"expression-unavailable",a.pose.expression);
    }
    if (reason==="speaker"&&a.pose.motion) return;
    const motion=a.pose.motion ? own(a.spec!.motions,a.pose.motion) : undefined;
    if (a.pose.motion&&!motion) report(a,"motion-unavailable",a.pose.motion);
    if (typeof motion==="object") {
      if (a.previousActionCue!==a.cueId) {
        a.previousActionCue=a.cueId;
        if (select(a,motion.clip,true,true)) return;
        report(a,"motion-unavailable",a.pose.motion!);
      }
      if (m.active) return;
    }
    if (typeof motion==="string") {
      if (select(a,motion)) return;
      report(a,"motion-unavailable",a.pose.motion!);
    }
    // An unavailable explicit motion holds the previous body pose if possible.
    if (!a.pose.motion || !m.active) select(a,baseClip(a))||select(a,a.spec!.idle);
  }
  function prepare(a:Actor,data:GLTF) {
    const group=new Group(), root=data.scene, mixer=new AnimationMixer(root);
    const m:Model={group,data,mixer,clips:new Map(data.animations.map(clip=>[clip.name,clip])),face:[],
      bones:[],colors:[],expression:null,fadeRemaining:0,time:0,finished:e=>{
        if (a.model===m&&m.active===e.action) select(a,baseClip(a),false,true)||select(a,a.spec!.idle,false,true);
      }};
    const materials=new Set<Material>(), headBones=new Set<Object3D>();
    root.traverse(o=>{
      const modelNode=String(o.userData.name??o.name).toLowerCase().replace(/[^a-z0-9]/g,"");
      if (o.name.startsWith("prop_")||modelNode==="trainingtop"||modelNode==="trainingshorts") o.visible=false;
      if (o.type==="Bone"&&/head|chest|spine|upper.arm/i.test(o.name)) headBones.add(o);
      if (!(o instanceof Mesh)) return;
      o.frustumCulled=false;
      if (o.morphTargetDictionary&&o.morphTargetInfluences&&own(o.morphTargetDictionary,"BlinkL")!==undefined) m.face.push(o);
      for (const material of Array.isArray(o.material)?o.material:[o.material]) {
        if (materials.has(material)) continue;
        materials.add(material);
        if (colorMaterial(material)) m.colors.push({material,color:material.color.clone()});
      }
    });
    m.bones=[...headBones].slice(0,20);
    m.mixer.addEventListener("finished",m.finished);
    group.add(root);scene.add(group);a.model=m;
    apply(a,"cue"); a.label.hidden=true;
  }
  function add(actor:ResolvedActor, pose:ActorPose, cueId:string) {
    const label=document.createElement("span"); label.className="story-actor-mark";
    label.dataset.actor=actor.actorId;label.textContent=actor.displayName;host.append(label);
    const a:Actor={actor,pose,label,cueId,spec:actor.renderer==="gltf" ? own(actorSpecs,actor.appearanceKey) : undefined,abort:new AbortController()};
    actors.set(actor.actorId,a);
    if (actor.renderer==="gltf"&&!a.spec) report(a,"actor-unregistered",actor.appearanceKey);
    if (renderer&&!contextLost&&a.spec) {
      const signal=a.abort.signal;
      void loadGltf(a.spec.assetKey,read,signal).then(data=>{
        if (signal.aborted||disposed||contextLost||actors.get(actor.actorId)!==a) {releaseData(data);return;}
        try {prepare(a,data);}
        catch (error) { if (a.model) removeModel(a); else releaseData(data); throw error; }
        refresh();
      }).catch((error:unknown)=>{
        if (signal.aborted) return;
        a.failed=true;
        report(a,"load-failed",error instanceof Error ? error.message : String(error));
      });
    }
    return a;
  }
  const cast={
    setRoster(input:readonly ResolvedActor[]) {
      clear();
      roster=new Map(input.map(a=>[a.actorId,a]));
    },
    setSpeaker(actorId?:string) {
      if (disposed) return;
      speaker=actorId??null;
      for (const a of actors.values()) {
        a.label.dataset.emphasis=actorId ? (a.actor.actorId===actorId?"speaking":"listening") : "none";
        apply(a,"speaker");
      }
      refresh();
    },
    show(cue:Parameters<PreviewCast["show"]>[0], signal:AbortSignal) {
      if (disposed||signal.aborted) return;
      if (scope!==signal) {clear();scope=signal;signal.addEventListener("abort",clear,{once:true});}
      if (cue.kind==="expression") {
        const a=actors.get(cue.actorId);
        if (a) {
          const {motion:_,...base}=a.pose;
          a.pose={...base,expression:cue.expression,...(cue.motion&&{motion:cue.motion})};
          a.cueId=cue.id;apply(a,"cue");
        }
      } else {
        framing=cue.framing; speaker=undefined;
        const desired=new Map(cue.actors.filter(a=>a.visible).map(a=>[a.actorId,a]));
        for (const [id,a] of actors) if (!desired.has(id)) {removeActor(a);actors.delete(id);}
        for (const [id,pose] of desired) {
          const actor=roster.get(id);
          if (!actor) continue;
          const a=actors.get(id)??add(actor,pose,cue.id);
          a.pose=pose;a.cueId=cue.id;a.label.dataset.slot=pose.slot;a.label.dataset.emphasis=pose.emphasis;
          apply(a,"cue");
        }
      }
      resize();refresh();
    },
    clear,
    setPaused(value:boolean) {if (paused!==value) {paused=value;last=0;refresh();}},
    setReducedMotion(value:boolean) {
      if (reduced===value) return;
      reduced=value;
      if (reduced) for (const a of actors.values()) if (a.model?.fading) {a.model.fading.stop();a.model.fading=undefined;}
      refresh();
    },
    dispose() {
      if (disposed) return;
      disposed=true; clear(); observer.disconnect();
      canvas.removeEventListener("webglcontextlost",contextFailure);
      document.removeEventListener("visibilitychange",refresh);
      renderer?.dispose(); if (!contextLost) renderer?.forceContextLoss(); renderer=undefined;
      canvas.remove();
    },
    inspect() {
      // Diagnostic snapshots are pull-only; never sample or allocate a trace every render frame.
      return {renderer:"three-glb",paused, reduced, contextLost,disposed,frameQueued:!!frame,frames, viewport:[width,height],
        released:{...released}, drawCalls:renderer?.info.render.calls??0, camera:{x:camera.position.x,y:camera.position.y,span:camera.top-camera.bottom},
        actors:[...actors].map(([id,a])=>{const m=a.model;return {id,slot:a.pose.slot, ready:!!m, failed:!!a.failed,
          position:m?.group.position.x,angleY:m?.group.rotation.y, scaleX:m?.group.scale.x,
          clip:m?.active?.getClip().name,loopCount:m?.active?.repetitions,clipTime:m?.active?.time,expression:m?.expression??null,
          faceMeshes:m?.face.length??0,
          face:m?.face.map(o=>Object.fromEntries([...faceKeys,...mouthKeys].filter(k=>own(o.morphTargetDictionary!,k)!==undefined)
            .map(k=>[k,o.morphTargetInfluences![o.morphTargetDictionary![k]!]])))??[],
          bones:m?.bones.flatMap(b=>b.quaternion.toArray())??[]};
        }),
      };
    },
  } satisfies PreviewCast & {inspect():unknown};
  return cast;
}
