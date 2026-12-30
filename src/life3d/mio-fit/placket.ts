import {Matrix3,Matrix4,Vector3,type SkinnedMesh} from "three";

type Vertex={i:number;x:number;y:number;z:number};
type Facing=Vertex&{a:number;b:number;c:number;tail:number};
const smooth=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);
function button(x:number,y:number,z:number){
  return {center:new Vector3(x,y,z),anchor:new Vector3(),delta:new Vector3(),matrix:new Matrix4(),rows:[] as Vertex[]};
}

// The three buttons sit on the same mesh as the cardigan. Work from their
// bind positions every time, even if the previous pose bent the placket.
export function fitPlacket(mesh:SkinnedMesh){
  const g=mesh.geometry,rig=mesh.skeleton;
  const p=g.getAttribute("position"),j=g.getAttribute("skinIndex"),w=g.getAttribute("skinWeight");
  const panel=g.getAttribute("_mio_panel");
  if(p?.count!==35771||panel?.count!==p.count||j?.count!==p.count||w?.count!==p.count||
    j.itemSize!==4||w.itemSize!==4||rig?.bones.length!==565)
    throw Error("澪的校服门襟与骨架不匹配");

  const pins=[button(-.002213,.741722,.1316732),button(-.001844,.80892,.1328113),button(-.001844,.8789803,.1326206)] as const;
  const [lower,middle,upper]=pins,rows:Facing[]=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),part=panel.getX(i);
    if(part===0){
      for(const {center:c,rows} of pins)
        if(Math.abs(x-c.x)<.012&&Math.abs(y-c.y)<.012&&Math.abs(z-c.z)<.005)rows.push({i,x,y,z});
    }else if(part===3&&y<1.042){
      rows.push({i,x,y,z,a:0,b:0,c:0,tail:smooth((1.042-y)/.078)});
    }else if(part===1&&y<.988&&z>.049&&Math.abs(x+.00184)<.124){
      // Blend a pin shift across both sides of the UV seam and into the lapels.
      const spread=smooth((.124-Math.abs(x+.00184))/.094)*smooth((z-.049)/.052);
      const u=smooth((y-lower.center.y)/(middle.center.y-lower.center.y));
      const v=smooth((y-middle.center.y)/(upper.center.y-middle.center.y));
      const a=(1-u)*(.58+.42*smooth((y-.709)/.029))*spread,b=u*(1-v)*spread,c=v*(1-smooth((y-.893)/.095))*spread;
      if(a+b+c>0)rows.push({i,x,y,z,a,b,c,tail:0});
    }
  }
  if(lower.rows.length!==197||middle.rows.length!==185||upper.rows.length!==185)
    throw Error("澪的校服门襟缺少配套的三颗扣子");

  // The renderer may replace the palette when it first creates a bone texture.
  function skin(i:number,m:Matrix4){
    const e=m.elements,palette=rig.boneMatrices!;
    e.fill(0);
    for(let k=0;k<4;k++){
      const weight=w.getComponent(i,k);
      if(!weight)continue;
      const offset=j.getComponent(i,k)*16;
      for(let h=0;h<16;h++)e[h]=e[h]!+weight*palette[offset+h]!;
    }
    return m.multiply(mesh.bindMatrix).premultiply(mesh.bindMatrixInverse);
  }
  const transform=new Matrix4(),rotation=new Matrix3();
  const tmp=new Vector3(),up=new Vector3(),front=new Vector3(),shift=new Vector3();
  let changed=false;
  function restore(){
    if(!changed)return;
    for(const {i,x,y,z} of rows)p.setXYZ(i,x,y,z);
    for(const pin of pins)for(const {i,x,y,z} of pin.rows)p.setXYZ(i,x,y,z);
    changed=false;p.needsUpdate=true;
  }
  function apply(){
    up.set(0,0,0);front.set(0,0,0);
    for(const pin of pins){
      skin(pin.rows[0]!.i,pin.matrix);
      pin.anchor.copy(pin.center).applyMatrix4(pin.matrix);
      up.add(tmp.setFromMatrixColumn(pin.matrix,1));
      front.add(tmp.setFromMatrixColumn(pin.matrix,2));
    }
    up.normalize();
    front.addScaledVector(up,-front.dot(up)).normalize();
    const l=shift.subVectors(middle.anchor,lower.anchor).dot(up),h=shift.subVectors(upper.anchor,middle.anchor).dot(up);
    // Solve for minimum displacement with 25.8 mm clearance and keep the
    // lowest shank within 10 mm of its ribbed hem, including during a bow.
    const gap=.0258,short=gap-Math.min(l,h);
    if(short<=0)return restore();
    const a=Math.max(-.010,Math.min(0,(l-gap)*.5,(2*l+h-3*gap)/3));
    const b=Math.max(a+gap-l,Math.min(0,(h-gap)*.5)),c=Math.max(0,b+gap-h);
    const press=smooth(short/.027);
    lower.delta.copy(up).multiplyScalar(a).addScaledVector(front,-.40*a);
    middle.delta.copy(up).multiplyScalar(b).addScaledVector(front,.0135*press+.37*Math.abs(b));
    upper.delta.copy(up).multiplyScalar(c).addScaledVector(front,.0035*press+.48*c);
    for(const pin of pins){
      shift.copy(pin.delta).applyMatrix3(rotation.setFromMatrix4(pin.matrix).invert());
      for(const {i,x,y,z} of pin.rows)p.setXYZ(i,x+shift.x,y+shift.y,z+shift.z);
    }
    for(const row of rows){
      shift.copy(lower.delta).multiplyScalar(row.a).addScaledVector(middle.delta,row.b).addScaledVector(upper.delta,row.c);
      if(row.tail)shift.copy(front).multiplyScalar(row.tail*(.010*press+.50*c)).addScaledVector(up,row.tail*.0031*press);
      shift.applyMatrix3(rotation.setFromMatrix4(skin(row.i,transform)).invert());
      p.setXYZ(row.i,row.x+shift.x,row.y+shift.y,row.z+shift.z);
    }
    changed=true;p.needsUpdate=true;
  }
  return {apply,restore};
}
