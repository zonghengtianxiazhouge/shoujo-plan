// These six 12 m rail pieces also carry the two overhead wires. Replace
// them with the deck as one unit, leaving all moving gate hardware separate.
const sections=new Map<number,number>([
 [-687.11592,52.21382],[-676.17368,47.28837],[-665.18344,42.47023],
 [-654.19161,37.65569],[-643.19671,32.8482],[-632.19946,28.04605],
]);

export function replacesRailbed(name:string,x:number,z:number,y:number):boolean{
 if(y!==0)return false;
 if(name==='railwalk')return x===-660.54219&&z===40.43731;
 return name==='rail'&&sections.get(x)===z;
}
