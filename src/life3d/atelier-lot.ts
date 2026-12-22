import {Mesh, type Object3D} from "three";

// Keep the cached scene, physics receivers and camera data intact. Only the
// render index of a private geometry copy changes during the enhanced preset.
export function rebuildLot(root:Object3D,asset:string) {
 const room=asset==="places/room-art.glb",street=asset==="places/street-art.glb",roof=asset==="places/rooftop-art.glb";
 const restore:(()=>void)[]=[];
 root.traverse(o=>{
  if(!(o instanceof Mesh))return;
  const name=o.name;
  if(room&&/^(SleepingDuvet|BeddingCover|ClockHour|ClockMinute|BathDoor|RainWindow|Ceiling)/.test(name))return;
  if(!room&&!street&&!roof){
    if(name==="Outside"){
      const saved=o.visible;o.visible=false;restore.push(()=>{o.visible=saved;});
    }
    return;
  }
  if(roof&&name==="Outside"){
    const saved=o.visible;o.visible=false;restore.push(()=>{o.visible=saved;});return;
  }
  if(room&&/^(Outside|LampCity|Leaf|WindowFrame|Curtain|Cloth|Display)/.test(name)){
    const saved=o.visible;o.visible=false;restore.push(()=>{o.visible=saved;});return;
  }
  const prev=o.geometry,index=prev.index;if(!index)return;
  const p=prev.getAttribute("position"),next:number[]=[];
  for(let i=0;i<index.count;i+=3){
    let x=0,y=0,z=0;
    for(let j=i;j<i+3;j++){
      const v=index.getX(j);
      x+=p.getX(v)/3;y+=p.getY(v)/3;z+=p.getZ(v)/3;
    }
    if(room){
      const mattress=name==="Fabric"&&x>.936&&x<2&&z> -2.53&&z<-.4&&y>.22&&y<.661;
      if(!mattress&&(z<-.794||name==="WoodZ"&&y<.015||name==="Fabric"&&Math.abs(x)<1.16&&y<.03))continue;
    }else if(roof){
      if(z < -14&&y> -7)continue;
      if((name==="Leaf"||name==="Studio")&&z< -3.4&&z> -4.23&&x< -2.302&&x> -4.01&&y<1.)continue;
    }else{
      if(z>2.4&&z<14.15&&Math.abs(x-33)<4.39)continue;
      if(z>1.2&&z<7.51&&x>26&&x<39.74&&['Leaf','Scenery','Outside'].includes(name)&&y>1.31)continue;
      if(z>1.2&&z<5.75&&Math.abs(x-33)<6.38&&y>.17&&['Scenery','Leaf','WoodX','WoodY','WoodZ'].includes(name))continue;
      if(z>2.52&&z<5.4&&Math.abs(x-33)<5.72&&y>.17&&name!=='Metal'&&x>27.36)continue;
      if(z>2.5&&z<5.4&&Math.abs(x-33)<5.72&&name==='Metal'&&y<1.56)continue;
    }
    next.push(index.getX(i),index.getX(i+1),index.getX(i+2));
  }
  if(next.length===index.count)return;
  const current=prev.clone();current.setIndex(next);
  o.geometry=current;restore.push(()=>{o.geometry=prev;current.dispose();});
 });
 return ()=>restore.forEach(f=>f());
}
