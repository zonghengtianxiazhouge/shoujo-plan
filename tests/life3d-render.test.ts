import test from "node:test";
import assert from "node:assert/strict";
import {
  AnimationClip,BatchedMesh,BoxGeometry,PerspectiveCamera,BufferAttribute,DoubleSide,Float32BufferAttribute,Group,
  InstancedMesh,Matrix4,Mesh,MeshLambertMaterial,NumberKeyframeTrack,Scene,SkinnedMesh,Vector3,
  ShaderChunk,ShaderLib,type WebGLProgramParametersWithUniforms,type WebGLRenderer,
} from "three";
import {streetscape} from "../src/life3d/walk/grove.ts";
import type {Plan} from "../src/life3d/walk/path.ts";
import {nearCover} from "../src/life3d/walk/occlusion.ts";
import {cutPattern} from "../src/life3d/wardrobe.ts";
import {omitIdleFitKeys} from "../src/life3d/cast-actor.ts";
import {crowdFinishes,prepareDistrict} from "../src/life3d/walk/district.ts";
import {lightTable} from "../src/life3d/walk/lamps.ts";
import {ink} from "../src/life3d/walk/surface.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";

test("同一地块给校外保留完整灯序，室内按楼层取原序列，临界灯退回逐灯判断",()=>{
  const lights:Plan["lamps"]=[[16,6,-90,5,1,0,0],[16,1,-90,5,2,0,0],[16,4,-90,5,3,0,0],[16,3,-90,5,4,0,0]];
  const tile=lightTable(lights);
  const key=4*(Math.floor(16/3)+352+(Math.floor(-90/3)+219)*512);
  const data=tile.image.data as Float32Array;
  const first=data[key]!;
  assert.deepEqual([...data.slice(key+1,key+4)],[4,2,2]);
  assert.deepEqual(Array.from({length:8},(_,i)=>data[4*first+8*i+4]),[1,2,3,4,2,4,1,3]);
  tile.dispose();
  const edge=lightTable([...lights,[16,3.52,-90,5,1,0,0]]);
  assert.equal(edge.image.data![key+2],-1);
  edge.dispose();
});

test("路人只对已知涂层走短着色路径，替换的衣片也必须符合条件",()=>{
  const body=new BoxGeometry();
  body.setAttribute("skinWeight",new Float32BufferAttribute([1,0,0,0],4));
  body.setAttribute("_surface",new Float32BufferAttribute([40,41,45.3,48,49,50],1));
  const spare=body.clone();
  assert.ok(crowdFinishes([body,spare]));
  const weights=spare.getAttribute("skinWeight");
  weights.setZ(0,1e-9);
  assert.equal(crowdFinishes([body,spare]),false);
  weights.setZ(0,0);weights.setW(0,.5);
  assert.equal(crowdFinishes([body,spare]),false);
  weights.setW(0,0);
  spare.getAttribute("_surface").setX(0,25);
  assert.equal(crowdFinishes([body,spare]),false);
  spare.deleteAttribute("_surface");
  assert.equal(crowdFinishes([body,spare]),false);
});

test("两权重只用于已核对的路人；普通蒙皮和人物明暗着色块不受影响",()=>{
  const original=ShaderChunk.lights_fragment_begin,base=ShaderChunk.skinbase_vertex;
  const cloth=ink("walkby",{value:0},{value:new Vector3()},{uniforms:{}} as Daylight);
  function link(){
    const shader={...ShaderLib.lambert!,uniforms:{}} as WebGLProgramParametersWithUniforms;
    cloth.onBeforeCompile(shader,{} as WebGLRenderer);
    return shader;
  }
  const pair=link();
  assert.match(pair.vertexShader,/getBoneMatrix\( skinIndex\.y \)/);
  assert.doesNotMatch(pair.vertexShader,/getBoneMatrix\( skinIndex\.[zw] \)/);
  assert.match(pair.fragmentShader,/dot\( geometryNormal, directLight\.direction \) > 0\.0 \) \? getShadow\( directionalShadowMap/);
  cloth.defines=undefined;
  assert.match(link().vertexShader,/#include <skinbase_vertex>/);
  assert.equal(ShaderChunk.lights_fragment_begin,original);
  assert.equal(ShaderChunk.skinbase_vertex,base);
  cloth.dispose();
});

test("遮挡只给固定实体复用原三角形和实例变换，离开近处后停止绘制",()=>{
  const cover=nearCover();
  const make=(finish:number,transparent=false)=>{
    const g=new BoxGeometry();
    g.setAttribute("_surface",new Float32BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(finish),1));
    const mesh=new InstancedMesh(g,new MeshLambertMaterial({side:DoubleSide,transparent}),2);
    mesh.setMatrixAt(1,new Matrix4().makeTranslation(3,0,1));
    mesh.position.set(50,0,10);mesh.rotation.y=.6;mesh.updateMatrixWorld();
    mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;mesh.castShadow=true;
    return mesh;
  };
  const desks=make(1);cover.add(desks);
  const mask=desks.children[0]!;
  assert.ok(mask instanceof InstancedMesh);
  assert.equal(mask.geometry,desks.geometry);assert.deepEqual(mask.instanceMatrix.array,desks.instanceMatrix.array);
  assert.deepEqual(mask.matrixWorld,desks.matrixWorld);assert.equal(mask.castShadow,false);
  assert.equal(mask.material.colorWrite,false);assert.equal(mask.layers.mask,1);assert.ok(mask.renderOrder<desks.renderOrder);
  cover.update(new Vector3(50,0,12));assert.equal(mask.visible,true);
  cover.update(new Vector3(0,0,3));assert.equal(mask.visible,false);assert.equal(desks.visible,true);
  const moving=make(1),bed=make(1);moving.matrixAutoUpdate=true;
  bed.geometry.morphAttributes.position=[bed.geometry.getAttribute("position") as BufferAttribute];
  for(const special of [moving,bed,make(37),make(4),make(3,true),make(100)]){
    cover.add(special);assert.equal(special.children.length,0);
  }
});

test("街景按各镜头和阴影独立筛选；切换细节后使用新几何的包围球",()=>{
  const scene=new Scene(),material=new MeshLambertMaterial();
  const plan={items:[["tree",0,0,-8,0],["tree",0,0,8,0],["meadow",0,0,-8,0],["lamp",0,0,-8,0]]} as Plan;
  const shapes=new Map(["tree","mid_tree","distantTree","meadow","lamp"].map(id=>[id,new BoxGeometry()]));
  shapes.get("mid_tree")!.translate(25,0,0);
  const district=streetscape(scene,plan,shapes,material,material);
  const front=new PerspectiveCamera(60,1,.1,50),back=front.clone();
  back.rotation.y=Math.PI;back.updateMatrixWorld();
  const grove=scene.getObjectByName("avenue")!;
  assert.ok(grove instanceof BatchedMesh);
  const renderer={} as WebGLRenderer;
  const visible=(shadow=false)=>{
    if(shadow)grove.onBeforeShadow(renderer,scene,front,back,grove.geometry,material,new Group());
    else grove.onBeforeRender(renderer,scene,front,grove.geometry,material,new Group());
    return [grove.getVisibleAt(0),grove.getVisibleAt(1)];
  };
  district.update(0,0);
  assert.deepEqual(visible(),[true,false]);
  assert.deepEqual(visible(true),[false,true]);
  assert.deepEqual(visible(),[true,false]);
  district.update(50,0);assert.deepEqual(visible(),[false,false]);
  district.update(100,0);assert.deepEqual(visible(true),[false,false]);
  district.update(0,0);assert.deepEqual(visible(),[true,false]);
  // Leave the entire patch, then return near a level-of-detail boundary.
  district.update(1000,700);assert.deepEqual(visible(),[false,false]);
  district.update(1001,700);assert.deepEqual(visible(true),[false,false]);
  district.update(0,0);assert.deepEqual(visible(true),[false,true]);
});

test("借用街景只在绘制时换场，归还原材质并保留切换距离内的细节",()=>{
  const owner=new Scene(),walk=new Scene(),mat=new MeshLambertMaterial(),other=new MeshLambertMaterial();
  const shapes=new Map(["tree","mid_tree","distantTree"].map(k=>[k,new BoxGeometry()]));
  const plan={items:[["tree",0,0,0,0]]} as Plan;
  const scenery=streetscape(owner,plan,shapes,mat,mat);
  const grove=owner.getObjectByName("avenue");
  assert.ok(grove instanceof BatchedMesh);
  const fine=grove.getGeometryIdAt(0);
  scenery.update(50,0);
  scenery.update(39.5,0); // returning from afar keeps mid detail until 39 m
  const mid=grove.getGeometryIdAt(0);
  assert.notEqual(mid,fine);
  const cancel=scenery.visit(walk,other,new MeshLambertMaterial());
  cancel.dispose();
  assert.equal(grove.parent,owner);
  const visit=scenery.visit(walk,other,new MeshLambertMaterial());
  visit.update(1,0);
  assert.equal(grove.parent,walk);
  assert.equal(grove.material,other);
  assert.equal(grove.getGeometryIdAt(0),fine);
  visit.dispose();
  assert.equal(walk.children.length,0);
  assert.equal(grove.parent,owner);
  assert.equal(grove.material,mat);
  assert.equal(grove.getGeometryIdAt(0),mid);
});

test("衣片只复制用到的顶点；不焊接缝线、不改骨骼权重或原始索引",()=>{
  const g=new BoxGeometry(),index=g.index!.array.slice();
  const weights=new Uint16Array(g.getAttribute("position").count*4).map((_,i)=>i*97);
  g.setAttribute("skinWeight",new BufferAttribute(weights,4,true));
  const order=[7,5,4,7,4,6],piece=cutPattern(g,order);
  assert.equal(piece.getAttribute("position").count,4);assert.deepEqual(g.index!.array,index);
  for(const [name,attr] of Object.entries(g.attributes)){
    const next=piece.getAttribute(name);
    assert.equal(next.normalized,attr.normalized);assert.equal(next.array.constructor,attr.array.constructor);
    for(const [i,row] of order.entries())for(let k=0;k<attr.itemSize;k++)
      assert.equal(next.getComponent(piece.index!.getX(i),k),attr.getComponent(row,k));
  }
  piece.getAttribute("position").setX(0,42);assert.notEqual(g.getAttribute("position").getX(7),42);
});

test("同学只略过未使用的试衣形态，保留表情、非零权重、共享变形和动画",()=>{
  const make=(key:string)=>{
    const g=new BoxGeometry();g.morphAttributes.position=[g.getAttribute("position") as BufferAttribute];
    const mesh=new Mesh(g);mesh.morphTargetDictionary={[key]:0};return mesh;
  };
  for(const key of ["LongerHem","OriginalCoveredVolume","OriginalSkirtFit"]){
    const scene=new Group(),fit=make(key),shared=fit.clone();
    scene.add(fit,shared);shared.morphTargetInfluences![0]=.5;
    omitIdleFitKeys({scene,animations:[]});assert.ok(fit.geometry.morphAttributes.position);
    shared.morphTargetInfluences![0]=0;
    omitIdleFitKeys({scene,animations:[new AnimationClip("move",1,[new NumberKeyframeTrack("skirt.morphTargetInfluences[0]",[0,1],[0,1])])]});
    assert.ok(fit.geometry.morphAttributes.position);
    omitIdleFitKeys({scene,animations:[]});assert.equal(fit.geometry.morphAttributes.position,undefined);
    assert.equal(shared.morphTargetInfluences,undefined);
  }
  const face=make("BlinkL");omitIdleFitKeys({scene:new Group().add(face),animations:[]});
  assert.ok(face.geometry.morphAttributes.position);
});

test("同场预编译复用人物的真实顶点布局和材质，不清掉澪的表情",async()=>{
  const face=new SkinnedMesh(new BoxGeometry()),actor=new Group().add(face),town=new Scene();
  face.name="Mio_Face";face.geometry.morphAttributes.position=[face.geometry.getAttribute("position") as BufferAttribute];
  let used=false;
  const renderer={
    extensions:{has:()=>true},
    compile:(model:SkinnedMesh,_camera:unknown,scene:Scene)=>{
      assert.equal(scene,town);assert.equal(model.material,face.material);
      assert.equal(model.geometry.getAttribute("position"),face.geometry.getAttribute("position"));
      assert.deepEqual(model.geometry.morphAttributes,{});used=true;
    },
    compileAsync:async()=>{},
  } as unknown as WebGLRenderer;
  await prepareDistrict(renderer,town,undefined,actor);
  assert.equal(used,true);assert.equal(face.parent,actor);assert.ok(face.geometry.morphAttributes.position);
});
