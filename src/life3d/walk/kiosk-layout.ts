// Match just the school pair, court machine and adjacent dispenser. Keep the plan's
// collision volumes and working lamp sockets, including the raised pair.
export function replacesKiosk(key:string,x:number,z:number,y:number):boolean{
 if(key==='waterStation'||key==='mid_waterStation')return x===50.652&&z===-116.338&&y===0;
 if(key!=='vending'&&key!=='mid_vending')return false;
 return y===.011&&z===-44.014&&(x===38.102||x===39.392)
     ||y===0&&z===-116.334&&x===49;
}
