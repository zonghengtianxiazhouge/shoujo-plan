import logic from "json-logic-js";
import type {Gate} from "./wire.ts";
const expr=new WeakMap();
export const jsonlogic:Gate=(clause,f)=>{
  let e=expr.get(clause);if(!e){
    const v=(k:string)=>({var:k});
    const terms=[...(clause.all??[]).map(v),...(clause.none??[]).map(k=>({"!":v(k)}))];
    if(clause.any)terms.push({or:clause.any.map(v)} as any);
    e={and:terms};expr.set(clause,e);
  }
  return logic.apply(e,f)===true;
};
