// Independent of the entrance, hanging boxes and public yard.
// Match the original trunks, auxiliary crowns, hedge stems and attached florets
// together. Never leave the cheap distance crown visible over the new tree.
const backTrees=new Map<number,[number,string]>([
 [-232.14719,[-177.2533,'1']],[-239.16257,[-177.61842,'3']],
]);
const rearPots=[
 [-233.49687,-173.77235,'1'],[-233.02563,-173.81302,'2'],[-232.55438,-173.85369,'3'],
] as const;
const libraryTrees=new Set([20.243,23.947,27.651,31.355,35.059]);
const crown=/^(?:(?:mid_)?(?:tree|leafCrown)|distantTree)([13])$/;
const shrubs=/^(?:mid_)?hedge[0-3]$/;
const petals=/^(?:mid_)?hydrangea[0-3]$/;

export function replacesShioriGarden(name:string,x:number,z:number,y:number):boolean{
 if(x>=-233.66&&x<=-232.39&&z>=-174&&z<=-173.64){
  if(y===.074)return rearPots.some(([u,v,k])=>x===u&&z===v&&(name==='pot'+k||name==='mid_pot'+k));
  return y>.54&&y<.70&&rearPots.some(([u,v,k])=>
   (x-u)**2+(z-v)**2<.155**2&&(name==='hydrangea'+k||name==='mid_hydrangea'+k));
 }
 if(x< -239.6||x> -229.8||z< -177.7||z> -174.3)return false;
 const tree=backTrees.get(x);
 if(tree&&tree[0]===z&&y===0)return crown.exec(name)?.[1]===tree[1];
 if(z< -175.9)return false;
 if(y===0)return shrubs.test(name)||name==='meadow2'||name==='mid_meadow2';
 return y>.77&&y<1&&petals.test(name);
}

export function replacesLibraryGarden(name:string,x:number,z:number,y:number):boolean{
 if(x<17.6||x>35.2||z< -118.1||z> -116)return false;
 if(z===-116.017&&y===0&&libraryTrees.has(x))return crown.exec(name)?.[1]==='3';
 if(y===0)return z===-117.819&&shrubs.test(name);
 return z< -117.54&&y>.77&&y<1&&petals.test(name);
}
