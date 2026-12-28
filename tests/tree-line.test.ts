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
  const boundaries=[0,16,32,48,64,76.5,77,82.5,83,119,120.5,121,221,353.5,354,459.5,460,900,120];
  for(const direction of [1,-1])for(const d of boundaries){
    streets.update(direction*d,0);
    const route=[front,front.clone(),back,front];
    const passes=route.map(visible);
    const normal=expected(d);
    assert.deepEqual(passes,[normal,normal,[false,false,false],normal],"distance "+direction*d);
  }
  for(const d of [355,120,0,460]){
    const visit=streets.visit(walk,away,new MeshLambertMaterial());
    visit.update(0,d);
    assert.equal(far.parent,walk);
    assert.equal(far.material,away);
    assert.deepEqual(visible(front),expected(d));
    visit.dispose();
    assert.equal(far.parent,scene);
    assert.equal(far.material,material);
    assert.deepEqual(visible(front),expected(120));
  }
  assert.equal(rewrites,0);
});

test("树列两个矩阵列可还原远近批次完整放置，不重算旋转角",()=>{
  const items:Plan["items"]=[["meadow",0,0,0,0],["house1",31,0,12,.4]];
  for(const [i,angle] of [0,.33,-2.4,Math.PI,Math.PI/2,4.33,-Math.PI/2,Math.PI*2].entries())
    items.push(["tree1",12.34-i,1.23+i,-9.3*i,angle]);
  const shapes=new Map(["tree1","mid_tree1","distantTree1","meadow","house1","distantHome1"].map(k=>{
    const g=new BoxGeometry();
    g.setAttribute("_surface",new Float32BufferAttribute(new Float32Array(g.getAttribute("position").count),1));
    return [k,g];
  }));
  const scene=new Scene(),canopy=new MeshLambertMaterial();
  streetscape(scene,{items} as Plan,shapes,new MeshLambertMaterial(),canopy);
  for(const name of ["avenue","treeLine"]){
    const batch=scene.getObjectByName(name);
    assert.ok(batch instanceof BatchedMesh);
    assert.equal(batch.material,canopy);
    const measured=new Matrix4();
    for(let i=0;i<batch.instanceCount;i++){
      batch.getMatrixAt(i,measured);
      const e=measured.elements;
      const expected=new Matrix4().set(
        e[0],0,-e[2],e[12],
        0,1,0,e[13],
        e[2],0,e[0],e[14],
        0,0,0,1,
      );
      assert.deepEqual(e.map(v=>v+0),expected.elements.map(v=>v+0),name+" #"+i);
    }
  }
});
