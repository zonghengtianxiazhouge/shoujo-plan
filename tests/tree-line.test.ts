import assert from "node:assert/strict";
import test from "node:test";
import {BatchedMesh,BoxGeometry,Float32BufferAttribute,Group,Matrix4,MeshLambertMaterial,PerspectiveCamera,Scene,type WebGLRenderer} from "three";
import {streetscape} from "../src/life3d/walk/grove.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

test("远景片区累计移动按原距离换档，切镜和借还保持原型顺序",()=>{
  const plan={items:[["treeWood0",0,0,0,.17],["house1",0,0,0,.44],["tree1",0,0,0,.81],["meadow",0,0,0,0]]} as Plan;
  const ids=["treeWood0","mid_treeWood0","distantTreeWood0","house1","distantHome1",
    "tree1","mid_tree1","distantTree1","meadow"];
  const shapes=new Map(ids.map(id=>[id,new BoxGeometry()]));
  const scene=new Scene(),walk=new Scene(),material=new MeshLambertMaterial(),away=new MeshLambertMaterial();
  const streets=streetscape(scene,plan,shapes,material,material);
  const far=scene.getObjectByName("treeLine");
  assert.ok(far instanceof BatchedMesh);
  assert.equal(far.castShadow,false);assert.equal(far.receiveShadow,false);
  const front=new PerspectiveCamera(53,1,.1,50);
  front.position.z=10;front.updateMatrixWorld();
  const back=front.clone();back.rotation.y=Math.PI;back.updateMatrixWorld();
  let rewrites=0;
  const assign=far.setGeometryIdAt.bind(far);
  far.setGeometryIdAt=(id,level)=>{rewrites++;return assign(id,level);};
  const visible=(camera:PerspectiveCamera)=>{
    far.onBeforeRender({} as WebGLRenderer,far.parent as Scene,camera,far.geometry,far.material,new Group());
    return [0,1,2].map(id=>far.getVisibleAt(id));
  };
  const expected=(d:number)=>[d>=77&&d<354,d>=121&&d<460,d>=83&&d<460];
  for(const d of [0,16,32,48,64,76.5,77,82.5,83,119,120.5,121,221,353.5,354,459.5,460,900,120]){
    streets.update(d,0);
    assert.deepEqual(visible(front),expected(d));
    assert.deepEqual(visible(front.clone()),expected(d)); // same clip, independent camera
    assert.deepEqual(visible(back),[false,false,false]);
    assert.deepEqual(visible(front),expected(d));
  }
  const visit=streets.visit(walk,away,new MeshLambertMaterial());
  visit.update(0,355);
  assert.equal(far.parent,walk);assert.equal(far.material,away);
  assert.deepEqual(visible(front),expected(355));
  visit.dispose();
  assert.equal(far.parent,scene);assert.equal(far.material,material);
  assert.deepEqual(visible(front),expected(120));
  assert.equal(rewrites,0);
});

test("树列两个矩阵列可还原远近批次完整放置，不重算旋转角",()=>{
  const items:Plan["items"]=[["meadow",0,0,0,0],["house1",31,0,12,.4]];
  for(const [i,angle] of [0,.33,-2.4,Math.PI,Math.PI/2,4.33].entries())
    items.push(["tree1",12.34-i,1.23+i,-9.3*i,angle]);
  const shapes=new Map(["tree1","mid_tree1","distantTree1","meadow","house1","distantHome1"].map(k=>{
    const g=new BoxGeometry();
    g.setAttribute("_surface",new Float32BufferAttribute(new Float32Array(g.getAttribute("position").count),1));
    return [k,g];
  }));
  const scene=new Scene(),canopy=new MeshLambertMaterial();
  streetscape(scene,{items} as Plan,shapes,new MeshLambertMaterial(),canopy);
  const m=new Matrix4();
  for(const name of ["avenue","treeLine"]){
    const batch=scene.getObjectByName(name);
    assert.ok(batch instanceof BatchedMesh);
    assert.equal(batch.material,canopy);
    for(let i=0;i<batch.instanceCount;i++){
      batch.getMatrixAt(i,m);
      const e=m.elements;
      assert.deepEqual(e.slice(4,12).map(v=>v+0),[0,1,0,0,-e[2]+0,0,e[0]+0,0]);
    }
  }
});
