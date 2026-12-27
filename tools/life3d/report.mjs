// Static coverage and sampled routine decks, never a Windows playthrough.
// Historical recordings under docs/assets/life3d belong to their original run.
import {writeFile,mkdir} from "node:fs/promises";
import {coverage,townPlaces,clips,config} from "./coverage.ts";
import {decks} from "./decks.ts";
import {setting} from "../../src/life3d/routine.ts";

const output="dist/life-evidence/coverage/";
await mkdir(output,{recursive:true});
const write=(name,text)=>writeFile(output+name,text+"\n");
const rows=coverage(),groups=decks();
const byKey=new Map(groups.map(g=>[g.sequence.join()+g.venue,g]));
const unique=list=>[...new Set(list)];
for(const row of rows)for(const c of row.cases){
  c.venue=setting(c.scene,c.anchor,c.sequence);
  const poses=byKey.get(c.sequence.join()+c.venue);
  c.sampledProps=unique((poses?.sampledClips??[]).flatMap(id=>clips[id].props));
}
const cases=rows.flatMap(row=>row.cases);
const routes=rows.find(row=>row.id===config.travelAction).cases;
const missing=rows.filter(row=>!row.registered||!row.cases.length||row.cases.some(c=>c.status==="验证失败"));
const table=(header,lines)=>[header,header.map(()=>"---"),...lines].map(row=>"| "+row.join(" | ")+" |").join("\n");
const matrix=[
  "# 青庭町 · 现行动作与实景映射",
  "本表只检查配置与检片编排。没有启动 Windows 客户端、播放画面或统计人物实际去过哪里。",
  rows.length+" 个行动，"+cases.length+" 条映射，其中 "+config.network.paths.length+" 对实测步道共 "+routes.length+
    " 个方向。按双向轨迹检查路程和时长，不表示单个角色拥有所有住处的出入权。",
  "按开放时段、值班表、设施和用餐许可检查地点，分列选购与付款等阶段。未模拟个人物资、意愿或最终结算。"+
    "各地点使用正式城镇机位。检片室原始分景只提供制作标尺，不计为发布模型。",
  "见[逐地点明细](actions.json)和[两分钟片段抽样](decks.json)。明细中的 props 是基础动作道具，sampledProps 为编排抽样覆盖。",
  table(["行动 ID","名称","逻辑设施","机位","基础动作","状态"],
    rows.map(r=>[r.id,r.label,unique(r.cases.map(c=>c.facility).filter(Boolean)).join("、")||"—",
      unique(r.cases.map(c=>c.anchor)).join("、"),unique(r.cases.flatMap(c=>c.sequence)).join("、")||"—",
      unique(r.cases.map(c=>c.status+(c.note?"："+c.note:""))).join("、")||"缺少映射"])),
  "## 实景机位",
  table(["地点","模型","机位数","关联映射"],Object.entries(townPlaces).map(([id,p])=>[
    config.places[id].label+" · "+id,p.file,Object.keys(p.anchors).length,cases.filter(c=>c.scene===id).length])),
];
await write("actions.json",JSON.stringify(rows,null,2));
await write("decks.json",JSON.stringify(groups,null,2));
await write("coverage.md",matrix.join("\n\n"));
if(missing.length)throw Error("映射未通过："+missing.map(row=>row.id).join("、"));
console.log(output+"coverage.md");
