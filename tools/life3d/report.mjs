import {writeFile,readFile,mkdir} from "node:fs/promises";
import {coverage,places,clips,config} from "./coverage.ts";
import {decks} from "./decks.ts";
import {setting} from "../../src/life3d/routine.ts";
const data=async name=>JSON.parse(await readFile("dist/life-evidence/"+name+".json"));
const docs="docs/assets/life3d/";
await mkdir(docs,{recursive:true});
// Retain the original (48-clip) release measurements alongside the new ones.
const write=(name,text)=>writeFile(docs+"long-"+name,text+"\n");
const rows=coverage();
const groups=decks();
const byKey=new Map(groups.map(g=>[g.sequence.join()+g.venue,g]));
for(const row of rows)for(const c of row.cases){
  c.venue=setting(c.scene,c.anchor,c.sequence);
  const poses=byKey.get(c.sequence.join()+c.venue);
  c.props=[...new Set((poses?.sampledClips??[]).flatMap(id=>clips[id].props))];
}
await writeFile(docs+"decks.json",JSON.stringify(groups,null,2)+"\n");
const play=await data("play"),night=await data("overnight"),perf=await data("perf");
const all=[...play.events,...night.frames,...(await data("relaxed")).map(r=>r.pose)];
const statuses=["完整实现","通用动作回退","尚未实现","验证失败"];
const count=Object.fromEntries(statuses.map(k=>[k,rows.filter(row=>row.cases.some(c=>c.status===k)).length]));
const unique=list=>[...new Set(list)];
const table=(header,lines)=>[header,header.map(()=>"---"),...lines].map(row=>"| "+row.join(" | ")+" |").join("\n");
const matrix=[
  "# 观察覆盖 · 正式小镇",
  "按程序行动 ID 查[逐地点和道具明细](long-actions.json)。用 sequence、venue 两列对照[两分钟片段清单](decks.json)，查各场合抽到的动作名。地点计入所有角色可进入的地点和继承的设施；它们不是澪的访问权限表。",
  rows.length+" 个行动；"+statuses.map(k=>k+" "+count[k]).join("，")+"。"+rows.reduce((n,r)=>n+r.cases.length,0)+
   " 条组合（包括 "+config.edges.length+" 条有向路段和分段机位）。",
  "完整实现指动作、道具与机位可表现该行动；回退指只演示部分内容的共用动作。烹调和用餐以同一份示意食材/餐食表现，不追踪具体菜谱；购买为手机付款姿态，不推断支付方式。步行显示实际路段和局部跟拍，隐私镜头只展示门外。",
  "“实局”列标出在本次正式游戏记录里实际出现的行动。空白项验证了映射与动作本身，未在这些游戏轨迹中触发。所有 "+Object.keys(clips).length+" 个动画均在网页检片室播放并核对道具。次要并行行动：坐着喝水有独立姿态，其余不能同播的喝水只作文字提示。同伴为占位人物。",
  table(["行动 ID","名称","逻辑设施","机位","动作","状态","实局"],
    rows.map(r=>[r.id,r.label,r.facility||"—",unique(r.cases.map(c=>c.anchor)).join("、"),
      unique(r.cases.flatMap(c=>c.sequence)).join("、")||"关门",unique(r.cases.map(c=>c.status+(c.note?"："+c.note:""))).join("、"),
      all.some(f=>f.action===r.id)?"有":""])),
  "## 地点与入口",
  "机位检查使用真实角色作尺度参照，不据此开放同伴私宅。各地点实景与发现的问题见[场景检查](scenes.md)。",
  table(["地点","资源","机位数","实局","行为映射检查"],Object.entries(places).map(([id,p])=>{
    const cases=rows.flatMap(r=>r.cases.filter(c=>c.scene===id));
    return [config.places[id].label+" · "+id,p.file,Object.keys(p.anchors).length,all.some(f=>f.place===id)?"有":"",
      cases.length?statuses.map(k=>cases.filter(c=>c.status===k).length).join(" / "):"区域入口"];
  })),
  "四栏计数顺序：完整实现 / 通用动作回退 / 尚未实现 / 验证失败。"
];
await write("actions.json",JSON.stringify(rows,null,2));
await write("coverage.md",matrix.join("\n\n"));
const mib=n=>(n/1048576).toFixed(1);
const texture=m=>m.images.reduce((n,t)=>n+t.width*t.height*4*(t.mipmap?4/3:1),0);
const a=perf.rows[0],low=perf.rows[1],high=perf.rows.slice(2);
const combined=[
  "# 浏览器实测 · 2026-12-03",
  perf.cpu+" / "+Math.round(perf.ram/1073741824)+" GiB / "+a.gpu+" / Edge "+perf.browser+"，WebGL 2，Windows 无头浏览器。通过本机服务分发；HTTP 缓存关闭。测量窗口不录屏。",
  "网页导航到首个公寓画面 "+perf.firstFrame+" ms。正式游戏全屏 1920 × 1080，高清 "+a.fps+" FPS，第 95 百分位帧间隔 "+a.p95+
    " ms；流畅模式以 "+low.width+" × "+low.height+" 绘制，"+low.fps+" FPS。目标上限 60。",
  "其余在检片室使用同一个游戏渲染器，以澪为比例参照。高清主镜头 "+Math.min(...high.map(r=>r.fps))+"–"+
    Math.max(...high.map(r=>r.fps))+" FPS。正式游戏以外的测量不含同行者或游戏面板。",
  "开局浏览器进程组合计工作集 "+mib(a.workingSet)+" MiB，全部采样中的最高值 "+
    mib(Math.max(...perf.rows.map(r=>r.workingSet)))+" MiB。这是隔离浏览器各进程的 Windows 驻留内存相加，含浏览器自身和共享页，可能重复计数；不等于独立显存。",
  "每组预热约 0.85 秒再测 "+(a.duration/1000).toFixed(1)+" 秒，按网页完成绘制提交的实际时间间隔计数，不是显示器呈现延迟。场景耗时从请求 GLB 到场景图可用，含本机读取、解析、材质准备，不含后续首次 GPU 上传；相同文件的相邻别名会复用缓存时间。JS 堆来自浏览器调试协议，不含独立显存。贴图按 RGBA8 加 mipmap 估算，非驱动实际内存。",
  "角色 "+a.actor.meshes+" 个网格（含全部道具，"+a.actor.skinned+" 个蒙皮），贴图 "+a.actor.images.map(i=>i.width+"×"+i.height).join("、")+"，共约 "+mib(texture(a.actor))+" MiB。原始 8192 贴图保留在源文件。高清保留至多 3 个场景，流畅只留当前场景，关闭实时阴影、后处理与平面倒影。额外显存主要是 2048² 阴影、全尺寸四重采样 HDR/深度缓冲和解析目标，未算入贴图列。",
  table(["地点/模式","FPS","P95 ms","超过 25 ms 帧","场景 ms","场景网格","场景贴图 MiB","绘制调用","三角形¹","JS 堆 MiB"],
    perf.rows.map(r=>[r.place+" / "+r.label,r.fps,r.p95,r.over25+"/"+r.frames,r.glbMs,r.model.meshes,
    mib(texture(r.model)),r.drawCalls,r.triangles,mib(r.heap.usedSize)])),
  "¹ 当前帧所有渲染通道合计，包含阴影、人物以及反射重复绘制。[原始记录](long-perf.json)另含帧数、P50/P99、光栅尺寸、WebGL 纹理和几何体数量。"
];
await write("performance.md",combined.join("\n\n"));
for(const [name,d] of [["perf",perf],["play",play],["overnight",night]])
  await write(name+".json",JSON.stringify(d,null,2));
