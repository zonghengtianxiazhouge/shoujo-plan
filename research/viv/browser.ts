import {siftOnly} from "./sift.ts";
import { verify } from "./lab.ts";
import { leanVerified } from "./lean.ts";
const out=document.querySelector("pre")!;
try{
  const v=await verify(),l=leanVerified();
  if(JSON.stringify(v.outcomes)!==JSON.stringify(l.outcomes)||JSON.stringify(v.control)!==JSON.stringify(l.control)||JSON.stringify(v.unprepared)!==JSON.stringify(l.unprepared))throw Error("parity failure");
  out.textContent=JSON.stringify({viv:v,lean:l,readOnlySifting:await siftOnly()},null,2);out.dataset.status="pass";
}catch(error){out.textContent=String(error);out.dataset.status="fail";throw error;}
