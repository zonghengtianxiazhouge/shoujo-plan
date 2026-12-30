import test from "node:test";
import assert from "node:assert/strict";
import {
  AnimationClip,BatchedMesh,Bone,Skeleton,BoxGeometry,PerspectiveCamera,BufferAttribute,DoubleSide,Float32BufferAttribute,Group,
  InstancedMesh,Matrix4,Mesh,MeshLambertMaterial,NumberKeyframeTrack,Scene,SkinnedMesh,Vector3,
  type WebGLRenderer,
} from "three";
import {stageStreet,streetscape} from "../src/life3d/walk/grove.ts";
import type {Plan} from "../src/life3d/walk/path.ts";
import {nearCover} from "../src/life3d/walk/occlusion.ts";
import {bindPieces} from "../src/life3d/wardrobe.ts";
import {omitIdleFitKeys} from "../src/life3d/cast-actor.ts";
import {crowdFinishes,prepareDistrict} from "../src/life3d/walk/district.ts";
import {lightTable} from "../src/life3d/walk/lamps.ts";

test("同一地块给校外保留完整灯序，室内按楼层取原序列，临界灯退回逐灯判断",()=>{
  const lights:Plan["lamps"]=[[16,6,-90,5,1,0,0],[16,1,-90,5,2,0,0],[16,4,-90,5,3,0,0],[16,3,-90,5,4,0,0]];
  const key=4*(Math.floor(16/3)+352+(Math.floor(-90/3)+219)*512);
  for(const ambiguous of [false,true]){
    const all=lights.slice();
    if(ambiguous)all.push([16,3.52,-90,5,1,0,0]);
    const tile=lightTable(all);
    try{
      const data=tile.image.data as Float32Array;
      if(ambiguous){assert.equal(data[key+2],-1);continue;}
      let cursor=data[key]!*4;
      const groups=[1,2,3].map(offset=>Array.from({length:data[key+offset]!},()=>{
        const intensity=data[cursor+4];cursor+=8;return intensity;
      }));
      assert.deepEqual(groups,[[1,2,3,4],[2,4],[1,3]]);
    }finally{tile.dispose();}
  }
});

test("路人只对已知涂层走短着色路径，替换的衣片也必须符合条件",()=>{
  const body=new BoxGeometry();
  body.setAttribute("skinWeight",new Float32BufferAttribute([1,0,0,0],4));
  body.setAttribute("_surface",new Float32BufferAttribute([40,41,45.3,48,49,50],1));
  const spare=body.clone();
  for(const [finish,fast] of [[40,true],[25,false],[41,true],[undefined,false]] as const){
    if(finish===undefined)spare.deleteAttribute("_surface");
    else spare.getAttribute("_surface").setX(0,finish);
    assert.equal(crowdFinishes([body,spare]),fast);
    assert.equal(crowdFinishes([spare,body]),fast);
    assert.ok(crowdFinishes([body]));
  }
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
  const desks=make(1);
  cover.add(desks);
  assert.equal(desks.children.length,1);
  const mask=desks.children[0]!;
  assert.ok(mask instanceof InstancedMesh);
  assert.equal(mask.geometry,desks.geometry);
  assert.deepEqual([mask.matrixWorld,mask.instanceMatrix.array],[desks.matrixWorld,desks.instanceMatrix.array]);
  assert.deepEqual([mask.castShadow,mask.material.colorWrite,mask.layers.mask,mask.renderOrder<desks.renderOrder],[false,false,1,true]);
  for(const [x,z,visible] of [[50,12,true],[0,3,false],[50,10,true],[0,3,false]] as const){
    cover.update(new Vector3(x,0,z));
    assert.equal(mask.visible,visible);assert.equal(desks.visible,true);
    assert.equal(desks.children[0],mask);
  }
  const moving=make(1),bed=make(1);moving.matrixAutoUpdate=true;
  bed.geometry.morphAttributes.position=[bed.geometry.getAttribute("position") as BufferAttribute];
  for(const special of [moving,bed,make(37),make(4),make(3,true),make(100)]){
    cover.add(special);assert.equal(special.children.length,0);
  }
});

test("分批组装街景时镜头不会提前看到半套网格",async()=>{
  const scene=new Scene(),material=new MeshLambertMaterial();
  const plan={items:[["tree",0,0,-8,0]]} as Plan;
  const shapes=new Map(["tree","mid_tree","distantTree"].map(id=>[id,new BoxGeometry()]));
  const pending:number[]=[];
  const town=await stageStreet(async()=>{pending.push(scene.children.length);},scene,plan,shapes,material,material);
  assert.ok(pending.length>=4&&pending.every(size=>size===0));
  for(const distance of [0,150,0]){
    town.update(distance,0);
    for(const name of ["avenue","treeLine"]){
      const matches=scene.children.filter(o=>o.name===name);
      assert.ok(matches.length===1&&matches[0] instanceof BatchedMesh,name);
    }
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
  for(const [x,z,eye,sun] of [
    [0,0,[true,false],[false,true]],
    [50,0,[false,false],[false,false]],
    [100,0,[false,false],[false,false]],
    [0,0,[true,false],[false,true]],
    [1000,700,[false,false],[false,false]],
    [1001,700,[false,false],[false,false]],
    [0,0,[true,false],[false,true]],
  ] as const){
    district.update(x,z);
    assert.deepEqual(visible(),eye,"camera "+x);
    assert.deepEqual(visible(true),sun,"shadow "+x);
    assert.deepEqual(visible(),eye,"return "+x);
  }
});

test("借用街景只在绘制时换场，归还原材质并保留切换距离内的细节",()=>{
  const owner=new Scene(),mat=new MeshLambertMaterial();
  const shapes=new Map(["tree","mid_tree","distantTree"].map(k=>[k,new BoxGeometry()]));
  const plan={items:[["tree",0,0,0,0]]} as Plan;
  const scenery=streetscape(owner,plan,shapes,mat,mat);
  const grove=owner.getObjectByName("avenue");
  assert.ok(grove instanceof BatchedMesh);
  const fine=grove.getGeometryIdAt(0);
  scenery.update(50,0);
  const mid=grove.getGeometryIdAt(0);
  assert.notEqual(mid,fine);
  const expect=(scene:Scene,material:MeshLambertMaterial,level:number)=>{
    assert.equal(grove.parent,scene);
    assert.equal(grove.material,material);
    assert.equal(grove.getGeometryIdAt(0),level);
  };
  // The return point is where the eye was at handoff, not at preparation.
  for(const [from,to,draw] of [[50,1,false],[50,1,true],[1,50,true],[1,50,false]] as const){
    const walk=new Scene(),facade=new MeshLambertMaterial(),leaves=new MeshLambertMaterial();
    let disposed=0;
    leaves.addEventListener("dispose",()=>disposed++);
    scenery.update(to,0);
    const visit=scenery.visit(walk,facade,leaves);
    scenery.update(from,0);scenery.update(39.5,0);
    const home=from===1?fine:mid;
    expect(owner,mat,home);
    if(draw){
      visit.update(to,0);
      expect(walk,facade,to===1?fine:mid);
    }
    visit.dispose();
    expect(owner,mat,home);
    assert.deepEqual([walk.children.length,disposed],[0,1]);
  }
});

test("衣片沿用原接缝和归一化权重，每位角色独立驱动肩袖，绑定错误时不留下半件衣服",()=>{
  const rig=()=>{
    const bones=["chest","handL"].map(name=>Object.assign(new Bone(),{name}));
    return new Skeleton(bones);
  };
  const g=new BoxGeometry(),index=g.index!.array.slice();
  const weights=new Uint16Array(g.getAttribute("position").count*4).map((_,i)=>i*97);
  g.setAttribute("skinWeight",new BufferAttribute(weights.slice(),4,true));
  g.morphAttributes.position=[g.getAttribute("position") as BufferAttribute];
  const top=new SkinnedMesh(g),anchor=new SkinnedMesh(),pattern=new Group().add(top);
  top.name="Top";top.bind(rig());anchor.bind(rig());
  const copy=bindPieces(pattern,["Top"],anchor),piece=copy.children[0] as SkinnedMesh;
  assert.equal(copy.visible,false);
  assert.equal(piece.skeleton,anchor.skeleton);
  assert.equal(piece.geometry,g);
  assert.deepEqual(g.index!.array,index);
  assert.equal(g.getAttribute("skinWeight").normalized,true);
  assert.deepEqual(g.getAttribute("skinWeight").array,weights);
  piece.morphTargetInfluences![0]=.6;
  assert.equal(top.morphTargetInfluences![0],0);
  assert.throws(()=>bindPieces(pattern,["Top","Pants"],anchor),/Pants/);
  top.skeleton.bones.reverse();
  assert.throws(()=>bindPieces(pattern,["Top"],anchor),/绑定/);
  top.skeleton.bones.reverse();
  top.skeleton.boneInverses[1]!.makeTranslation(0,.002,0);
  assert.throws(()=>bindPieces(pattern,["Top"],anchor),/绑定/);
  assert.equal(top.parent,pattern);
  assert.deepEqual(anchor.children,[]);
});

test("同学只略过未使用的试衣形态，保留表情、非零权重、共享变形和动画",()=>{
  const make=(key:string)=>{
    const g=new BoxGeometry();g.morphAttributes.position=[g.getAttribute("position") as BufferAttribute];
    const mesh=new Mesh(g);mesh.morphTargetDictionary={[key]:0};return mesh;
  };
  const track=new NumberKeyframeTrack("skirt.morphTargetInfluences[0]",[0,1],[0,1]);
  const move=new AnimationClip("move",1,[track]);
  for(const key of ["LongerHem","OriginalCoveredVolume","OriginalSkirtFit","BlinkL"]){
    const fit=make(key),copy=fit.clone(),scene=new Group().add(fit,copy);
    for(const [weight,animations] of [[.5,[]],[0,[move]],[0,[]]] as [number,AnimationClip[]][]){
      copy.morphTargetInfluences![0]=weight;
      omitIdleFitKeys({scene,animations});
      const preserve=key==="BlinkL"||weight>0||!!animations.length;
      assert.equal(!!fit.geometry.morphAttributes.position,preserve,key);
      if(!preserve)assert.equal(copy.morphTargetInfluences,undefined);
    }
  }
});

test("同场预编译复用人物的真实顶点布局和材质，不清掉澪的表情",async()=>{
  const face=new SkinnedMesh(new BoxGeometry()),actor=new Group().add(face),town=new Scene();
  face.name="Mio_Face";face.geometry.morphAttributes.position=[face.geometry.getAttribute("position") as BufferAttribute];
  const linked:SkinnedMesh[]=[];
  const renderer={
    extensions:{has:()=>true},
    compile:(model:SkinnedMesh,_camera:unknown,scene:Scene)=>{
      assert.equal(scene,town);assert.equal(model.material,face.material);
      assert.equal(model.geometry.getAttribute("position"),face.geometry.getAttribute("position"));
      linked.push(model);
    },
    compileAsync:async()=>{},
  } as unknown as WebGLRenderer;
  await prepareDistrict(renderer,town,undefined,actor);
  assert.ok(linked.length>0&&linked.every(model=>model!==face));
  for(const model of linked)assert.deepEqual(model.geometry.morphAttributes,{});
  assert.equal(face.parent,actor);assert.ok(face.geometry.morphAttributes.position);
});
