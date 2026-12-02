import { createHash } from "node:crypto";
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function blindPairs(id, context, byArm) {
  return [["A","B"],["B","C"],["C","D"]].flatMap(([a,b])=>{
    const flip=parseInt(hash([id,a,b]).slice(0,2),16)%2;
    return [[a,b],[b,a]].map(([left,right],position)=>{
      const sheet=hash([id,left,right,"persona/v1"]).slice(0,14);
      return {packet:1+(position+flip)%2,key:{sheet,id,left,right},
        sheet:{sheet,...context,left:byArm[left],right:byArm[right]}};
    });
  });
}
