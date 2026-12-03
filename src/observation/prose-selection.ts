// Select from editorial alternatives without storing a cursor or touching the simulation RNG.
export function choose<T>(lines:readonly T[], key:string, ordinal:number):T {
  let h=2166136261;
  for(let i=0;i<key.length;i++) h=Math.imul(h^key.charCodeAt(i),16777619);
  return lines[(((h>>>0)%lines.length)+(ordinal%lines.length)+lines.length)%lines.length]!;
}
