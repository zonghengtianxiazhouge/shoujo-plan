import { BufferAttribute, BufferGeometry, Group, Color, MeshStandardMaterial, SkinnedMesh, type Object3D } from "three";
import design from "./wardrobe-data.json" with { type: "json" };

// Sleepwear still uses the original vertex pattern. The pleated uniform and
// its sewn leg layer share that skeleton but must come off together.
function mioLayers(root:Object3D) {
  const body=root.getObjectByName("Mio_Mesh");
  const drape=root.getObjectByName("Mio_Drape");
  const original=body?.children.find((o):o is SkinnedMesh=>o instanceof SkinnedMesh
    && o.geometry.getAttribute("position").count===35771);
  if(!body || !original || !drape)throw Error("澪的校服网格与换装数据不匹配");
  return {body,original,drape};
}

// A pattern addresses vertices of the complete uniform. Keep each indexed
// triangle and seam, but only copy the rows this particular piece uses.
export function cutPattern(base:BufferGeometry,indices:number[]){
  if(Object.keys(base.morphAttributes).length||Object.values(base.attributes).some(a=>!(a instanceof BufferAttribute)))
    return base.clone().setIndex(indices);
  const pattern=new BufferGeometry(),rows:number[]=[];
  const slots=new Int32Array(base.getAttribute("position").count).fill(-1);
  pattern.setIndex(indices.map(i=>{
    if(slots[i]===-1)slots[i]=rows.push(i)-1;
    return slots[i]!;
  }));
  for(const [name,attr] of Object.entries(base.attributes)){
    const copy=new BufferAttribute(attr.array.slice(0,rows.length*attr.itemSize),attr.itemSize,attr.normalized);
    for(let i=0;i<rows.length;i++)copy.copyAt(i,attr as BufferAttribute,rows[i]!);
    pattern.setAttribute(name,copy);
  }
  return pattern;
}

export function mioOutfits(root:Object3D) {
  const {body,original,drape}=mioLayers(root);
  const rib=original.skeleton.bones.map(b=>/^coat(hem|button)\d+$/.test(b.name));
  const pajamas:SkinnedMesh[]=[];
  const make=(piece:keyof typeof design,name:string,tint:string)=>{
    const mesh=original.clone(),g=cutPattern(original.geometry,design[piece]);
    mesh.name=name;mesh.geometry=g;
    mesh.frustumCulled=false;mesh.visible=false;
    if(tint) {
      const pos=g.getAttribute("position"),color=new Float32Array(pos.count*3);
      const cloth=new Color(tint),light=new Color("#dedee4"),deep=new Color("#8194a7"),c=new Color();
      const ease=(v:number)=>Math.max(0,Math.min(1,v));
      const skin=g.getAttribute("skinIndex"),weights=g.getAttribute("skinWeight");
      const hipIndex=original.skeleton.bones.findIndex(b=>b.name==="hips");
      const coatIndex=original.skeleton.bones.findIndex(b=>b.name==="coathem");
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        const side=x>.00335?1:-1;
        // The uniform's knit stretches over the skirt. Do not apply its
        // clearance a second time to the pajama top or its buttons.
        if(piece==="top"||piece==="buttons")for(let j=0;j<4;j++){
          if(rib[skin.getComponent(i,j)])skin.setComponent(i,j,hipIndex);
        }
        if(piece==="top" && Math.abs(x-.00335)<.20 && y<.84){
          // The cardigan flares over a pleated skirt. A pajama hem follows the hips.
          const f=ease((.84-y)/.122), fit=f*f*(3-2*f);
          pos.setXYZ(i,.00335+(x-.00335)*(1-.20*fit),y-.013*fit,.012+(z-.012)*(1-.16*fit));
          // The original skirt clearance lifts the cardigan's front. Keep the pajama hem level.
          let coat=-1,hip=-1,free=-1;
          for(let j=0;j<4;j++){
            if(skin.getComponent(i,j)===coatIndex)coat=j;
            if(skin.getComponent(i,j)===hipIndex)hip=j;
            if(weights.getComponent(i,j)===0)free=j;
          }
          if(coat>=0 && hipIndex>=0 && (hip>=0||free>=0)){
            if(hip<0){hip=free;skin.setComponent(i,hip,hipIndex);}
            const cw=weights.getComponent(i,coat),amount=cw*ease((.838-y)/.075);
            weights.setComponent(i,coat,cw-amount);
            weights.setComponent(i,hip,weights.getComponent(i,hip)+amount);
          }
        }else if(piece==="legs"){
          const leg=(.058+.008*ease((y-.36)/.26))*side+.00335;
          const easeWidth=1.08+.17*ease((.59-y)/.35);
          pos.setXYZ(i,leg+(x-leg)*easeWidth,y,z*1.12);
        }else if(piece==="slippers"){
          pos.setY(i,.002+y*.64);
        }
        c.copy(cloth);
        if(piece==="top"){
          const seam=Math.abs(x-.004)<.013 && z>.09 && y<1.046;
          const cuff=Math.abs(x)>.317&&y<.85;
          if(seam || cuff)c.lerp(light,.82);
          else if(y<.728)c.lerp(light,.34);
          else c.lerp(deep,.04+.095*Math.cos((x+.003)*292+z*44)**2);
        }else if(piece==="legs"){
          if(y<.12)c.lerp(light,.56);
          else c.lerp(deep,.04+.11*Math.cos((x+.003)*275+z*43)**2);
        }
        color.set([c.r,c.g,c.b],i*3);
      }
      g.setAttribute("color",new BufferAttribute(color,3));
      g.computeVertexNormals();
      mesh.material=new MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:0});
    }
    body.add(mesh);pajamas.push(mesh);
  };
  make("hair","pajama_preserved_head_hair","");
  make("top","pajama_top","#a4b8cf");make("legs","pajama_trousers","#9eb2ca");
  make("slippers","pajama_slippers","#ded6d0");make("buttons","pajama_buttons","#657a96");
  return {uniform:[original,drape],pajamas};
}

// The PE kit is a separate Blender export. Bind its pieces by bone name,
// not by either file's joint order. Keep Mio's actual head, hands, hair,
// expressions and gait; the companion and lead use the same pattern.
export function trackUniform(root:Object3D,pattern:Object3D,paint:(group:Object3D)=>void,id="mio"){
  const lead=id==="mio";
  const uniform=lead?mioLayers(root):undefined;
  const original=uniform?.original??root.getObjectByName("Shoes");
  if(!(original instanceof SkinnedMesh))throw Error(id+" 缺少运动服挂点");
  const indices=new Map(original.skeleton.bones.map((b,i)=>[b.name,i]));
  const clothes=new Group();
  clothes.name="Aoniwa_PE";
  pattern.traverse(piece=>{
    if(!(piece instanceof SkinnedMesh))return;
    if(lead?piece.name.startsWith("Runners_"):piece.name!=="Runners_"+id)return;
    const mesh=piece.clone(),geometry=mesh.geometry=piece.geometry.clone();
    const slot=geometry.getAttribute("skinIndex");
    const map=piece.skeleton.bones.map(b=>indices.get(b.name));
    for(let i=0;i<slot.count;i++)for(let k=0;k<slot.itemSize;k++){
      const bone=map[slot.getComponent(i,k)];
      if(bone===undefined&&geometry.getAttribute("skinWeight").getComponent(i,k)!==0)
        throw Error("青庭运动服骨架与角色不匹配："+piece.name);
      slot.setComponent(i,k,bone??0);
    }
    mesh.bind(original.skeleton,original.bindMatrix);
    clothes.add(mesh);
  });
  if(clothes.children.length!==(lead?5:1))throw Error("青庭运动服缺少衣片");
  if(lead){
    const head=original.clone();
    const hair=root.getObjectByName("pajama_preserved_head_hair");
    head.geometry=hair instanceof SkinnedMesh?hair.geometry:cutPattern(original.geometry,design.hair);
    // A kit can finish loading while the original is hidden by sleepwear.
    head.name="training_preserved_head_hair";head.visible=true;head.frustumCulled=false;
    clothes.add(head);
  }
  paint(clothes);
  original.parent!.add(clothes);clothes.visible=false;
  return (enabled:boolean)=>{
    original.visible=!enabled;
    if(uniform)uniform.drape.visible=!enabled;
    clothes.visible=enabled;
  };
}
