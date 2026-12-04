import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";

const base="9d3f335f2d1cf739180f85a9f58d51cd8effdca5";
const archive=(mode,file)=>execFileSync("git",["show",base+":research/r2/evidence/spoken-v01/"+mode+"/"+file+".jsonl"],
  {encoding:"utf8"}).trim().split("\n").map(x=>JSON.parse(x));
// Diagnostic, not a training set or a style score. Some rows have a concrete
// provenance error; the rest are things a human should inspect.
const targets={
  s13:"复述来话／接梗比较",s14:"普通习惯问题误入回忆通道",s17:"睡眠问题未被接住",s19:"实际进食与表达材料缺口",
  s25:"熟悉关系中的打趣、冒犯和边界",s33:"自主是否被写成口头表态",s38:"短拒绝与重复边界",
  s41:"助手式倾听、说教或没有后续内容",s42:"助手式安抚及无必要追问",s45:"比喻是否自然",
  s53:"是否断言画过什么或答复机械",s57:"昨天误述成刚才",s61:"虚假的偏好来源",s62:"了解与愿意披露是两件事"
};
const rows=[];
for(const model of ["luna","sol"]){
  const responses=archive(model,"calls");
  for(const row of archive(model,"trials").filter(r=>targets[r.scene])){
    const raw=responses.find(c=>c.id.endsWith(".express")&&row.callIds.includes(c.id));
    const heard=responses.find(c=>c.task==="understand"&&row.callIds.includes(c.id));
    rows.push({source:base,model,arm:row.arm,scene:row.scene,review:targets[row.scene],
      chart:{before:row.before,profile:row.profile,context:row.factual},player:row.input,meaning:heard?.raw,
      sourceContext:row.packet,original:raw?.raw,actual:row.reply?.text,status:row.express?.status});
  }
}
rows.sort((a,b)=>a.scene.localeCompare(b.scene)||a.model.localeCompare(b.model)||a.arm.localeCompare(b.arm));
await writeFile(process.argv[2]??"research/r21/evidence/failure-cases.jsonl",rows.map(r=>JSON.stringify(r)).join("\n")+"\n");
