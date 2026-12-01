import {leanVerified} from "./lean.ts";
const out=document.querySelector("pre")!;
try {
  out.textContent=JSON.stringify(leanVerified(),null,2);
  out.dataset.status="pass";
} catch(error) {
  out.textContent=String(error);out.dataset.status="fail";throw error;
}
