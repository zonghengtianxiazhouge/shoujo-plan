// The two tennis yards share the old ground sampler, paths and collision.
// Leave all pool yardNet panels and the library-side grove untouched.
const screenX=[8.42,12.42,20.42,24.42,28.42,32.42,36.42,40.42,44.42];
const screenZ=[-160.42,-156.42,-152.42,-148.42,-144.42,-136.42,-132.42,-128.42,-124.42];

export function replacesTennis(name:string,x:number,z:number,y:number):boolean{
 if(name==='bench'){
  return y===.016&&z===-140.379&&(x===8.108||x===24.732||x===28.108||x===44.732);
 }
 if(y!==0)return false;
 if(name==='tennisCourt')return z===-142.42&&(x===16.42||x===36.42);
 if(name==='yardNet'){
  return ((z===-162.42||z===-122.42)&&screenX.includes(x))
   ||((x===6.42||x===46.42)&&screenZ.includes(z));
 }
 if(x!==11.471)return false;
 switch(z){
  case -163.919:return name==='tree0'||name==='leafCrown0'||name==='distantTree0';
  case -156.161:return name==='tree1'||name==='leafCrown1'||name==='distantTree1';
  case -149.789:return name==='tree2'||name==='leafCrown2'||name==='distantTree2'||name==='dogwoodSprays';
  default:return false;
 }
}
