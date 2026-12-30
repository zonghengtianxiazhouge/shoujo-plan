// Solid school wings on the far side of the tennis courts. The sports
// clubhouse, gates, paths and lamps remain independent placements.
export function replacesAnnex(key:string,x:number,z:number,y:number):boolean{
 return key==='annexWest'&&x===-12&&y===0&&
  (z===-84.73||z===-104||z===-123.43||z===-148.04||z===-167.36);
}
