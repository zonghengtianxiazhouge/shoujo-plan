// Rasterize the existing player header's paper airplane, without a platform-specific icon dependency.
import {deflateSync} from "node:zlib";
const crc=bytes=>{let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;};
const chunk=(name,b)=>{const t=Buffer.from(name),out=Buffer.alloc(b.length+12);out.writeUInt32BE(b.length);t.copy(out,4);b.copy(out,8);out.writeUInt32BE(crc(Buffer.concat([t,b])),out.length-4);return out;};
function inside(x,y,p){let yes=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,d]=p[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes;}return yes;}
export function gameIcon(){
 const size=256,stride=1+4*size,buf=Buffer.alloc(stride*size);
 const shapes=[[[[3,26],[43,5],[35,38],[23,29],[16,42],[15,27]],[37,108,145]],[[[15,27],[43,5],[23,27],[15,28]],[132,207,217]],[[[16,42],[21,26],[43,5],[24,29]],[66,152,173]]];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){let vals=[0,0,0,0];for(const a of [.25,.75])for(const b of [.25,.75]){
 const u=(x+a)/size*48,v=(y+b)/size*48, visible=Math.hypot(Math.max(0,Math.abs(u-24)-15),Math.max(0,Math.abs(v-24)-15))<8;
 if(!visible)continue;let col=[233,244,244];for(const [poly,pigment] of shapes)if(inside(u,v,poly))col=pigment;
 for(let i=0;i<3;i++)vals[i]+=col[i];vals[3]++;}const j=y*stride+1+x*4;for(let i=0;i<3;i++)buf[j+i]=vals[3]?Math.round(vals[i]/vals[3]):0;buf[j+3]=Math.round(vals[3]/4*255);}
 const h=Buffer.alloc(13);h.writeUInt32BE(size,0);h.writeUInt32BE(size,4);h[8]=8;h[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",h),chunk("IDAT",deflateSync(buf)),chunk("IEND",Buffer.alloc(0))]);}
