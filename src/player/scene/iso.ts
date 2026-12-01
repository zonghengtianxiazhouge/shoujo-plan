// A fixed orthographic camera. World units are shared by the floor, furniture and actors.
export type Point = readonly [x: number, y: number, z?: number];
export type Item = { depth: number; markup: string };
export function project(x: number, y: number, z = 0): [number, number] { return [x - y, (x + y) * .41 - z]; }
const xy = ([x,y,z]: Point) => project(x,y,z).map(n => +n.toFixed(2)).join(",");
export function face(points: Point[], fill: string, more = "") {
  return `<polygon points="${points.map(xy).join(" ")}" fill="${fill}" ${more}/>`;
}
export function line(a: Point, b: Point, color: string, width = 1) {
  return `<polyline points="${xy(a)} ${xy(b)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
}
export function tile(x: number, y: number, z: number, w: number, d: number, fill: string) {
  return face([[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]], fill);
}
export type Paint = readonly [top: string, left: string, right: string];
export function box(x: number, y: number, z: number, w: number, d: number, h: number, [top,left,right]: Paint) {
  const X=x+w,Y=y+d,Z=z+h;
  return face([[x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z]],left) +
    face([[X,y,Z],[X,Y,Z],[X,Y,z],[X,y,z]],right) + tile(x,y,Z,w,d,top);
}
export function sprite(x: number, y: number, z: number, markup: string, scale = 1) {
  const [u,v]=project(x,y,z);
  return `<g transform="translate(${u} ${v}) scale(${scale})">${markup}</g>`;
}
export const wood: Paint = ["#edc99c","#c29571","#a98167"];
export const white: Paint = ["#f7f6e9","#c5d9d6","#a5c3c5"];
export const metal: Paint = ["#d8e6e3","#a5b8ba","#80999f"];
export function ellipse(x: number,y: number,z: number,rx: number,ry: number,fill: string) {
  return sprite(x,y,z,`<ellipse rx="${rx}" ry="${ry}" fill="${fill}"/>`);
}
