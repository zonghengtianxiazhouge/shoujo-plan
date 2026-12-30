// Surveyed replacements for the school exterior only. The indoor set supplies
// the three floor slabs and internal partitions of the same schoolWing mesh.
// Keep all original collision, ground queries, moving doors and clock hands.
export function replacesCampus(name:string,x:number,z:number,y:number):boolean{
 switch(name){
  // Grove also generates distantTree records after loading the plan.
  // The gate planters below .74 m are independent from the hedge crowns.
  case 'tree0':case 'tree1':case 'tree2':case 'tree3':
  case 'distantTree0':case 'distantTree1':case 'distantTree2':case 'distantTree3':
  case 'leafCrown0':case 'leafCrown1':case 'leafCrown2':case 'leafCrown3':
   return (x>=8&&x<=93&&y>=-.001&&y<1.18&&((z>-83&&z<-35)||(z>-107&&z<-98)))
    ||(y===0&&((x===119.483||x===229.514)&&z>-211&&z<=-47
     ||(x===58||x===63||x===68||x===73)&&z===-121.726));
  case 'dogwoodSprays':
  case 'hedge0':case 'hedge1':case 'hedge2':case 'hedge3':
  case 'hydrangea0':case 'hydrangea1':case 'hydrangea2':case 'hydrangea3':
  case 'streetPlanter':case 'bench':
  case 'meadow0':case 'meadow1':case 'meadow2':
   return (x>=8&&x<=93&&y>=-.001&&y<1.18&&((z>-83&&z<-35)||(z>-107&&z<-98))
    &&(!name.startsWith('hydrangea')||y>.74||(z>-82.15&&z<-81.88)))
    ||(name==='bench'&&y===0&&z===-119.78&&(x===58||x===63||x===68||x===73));
  case 'schoolWing':case 'campusClock':case 'portico':
   return x===56&&z===-84&&y===0;
  case 'concreteFin':
   return x>=16&&x<=96&&x!==56&&x%8===0&&z===-84&&y===0;
  case 'Glass3762x1780':
   return (y===1.836||y===5.436)&&(z===-98||z===-84)
    &&x>=18&&x<=94&&(x-18)%4===0
    &&!(y===1.836&&(z===-98?x===86:x===54||x===58));
  case 'roofTank':
   return x===22.619&&z===-93.518&&y===7.231;
  case 'meshFence':
   return (y===7.804&&(z===-97.934||z===-84.078)&&x>=17&&x<=95&&(x-17)%2===0)
    ||(y===7.734&&(x===16.088||x===95.912)&&z>=-97&&z<=-85&&(z+97)%2===0);
  case 'gate':
   return x===56&&z===-37&&y===0;
  case 'mail':
   return x===49.686&&z===-80.712&&y===0;
  case 'gateDiary':
   return x===49.02&&z===-36.871&&y===0;
  case 'campusPaving':
   return x===0&&z===0&&y===0;
  case 'summerPier':
   return (x===46.83||x===65.56)&&z===-37&&y===0;
  case 'stoneFence':
   return ((x>=9&&x<=45&&(x-9)%4===0)||(x>=68&&x<=96&&x%4===0))&&z===-37&&y===0;
  case 'yardWicket':
   return x===6&&z===-77&&y===0;
  case 'parkingBay':
   return (x===15.831||x===20.799||x===25.767||x===30.735)
    &&(z===-47.341||z===-65.413)&&y===0;
  case 'cloister':
   return x===86.048&&z===-98&&y===0;
  case 'gardenLight':
   return (y===2.27&&z===-83.783&&(x===52.298||x===59.702))
    ||(y===1.162&&z===-36.855&&(x===47.025||x===64.975));
  case 'lamp':
   return y===0&&(x===50.514||x===61.486)&&(z===-43.687||z===-56.997||z===-70.307);
  case 'schoolLight':
   return (z===-81.887&&y===3.219&&(x===52.818||x===56||x===59.182))
    ||(x===86.048&&y===3.052&&(z===-103.106||z===-110.118||z===-117.13||z===-124.142));
  default:return false;
 }
}
