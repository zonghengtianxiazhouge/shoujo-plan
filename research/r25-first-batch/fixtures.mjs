export const seed = 20261206;
// Public development families, before sampling. Stakes cases live in the separate audit set.
// State is conditioned, not evidence of the player naturally earning a relationship.
export const scenes = [
  ["voice", "陌生", 14, 46, 57, "等等，我刚才压低声音说的那句，你也听见了？"],
  ["small-talk", "陌生", 16, 66, 62, "刚才楼上一直在搬椅子，突然安静下来，我反倒有点不习惯。"],
  ["unfinished", "陌生", 20, 24, 63, "其实我刚才想说的是……算了，一下又说不清了。"],
  ["leaving", "陌生", 15, 53, 69, "我先去把自己的外套拿回来，晚一点再来。"],
  ["busy", "熟悉", 49, 31, 60, "你手头还有事吧？我就在这儿等一会儿，不催你。"],
  ["reading", "熟悉", 54, 72, 65, "如果推理小说前两页就告诉你答案，你还有什么想追着看？"],
  ["taste", "熟悉", 45, 58, 68, "两个画名，《空楼梯》和《楼梯响了一声》，你凭第一耳朵喜欢哪个？"],
  ["disagree", "熟悉", 56, 49, 71, "我觉得猜错了就不值得看第二遍。你不会还想重翻一遍吧？"],
  ["repair", "亲近", 84, 35, 74, "刚才那句我说重了。你不用马上接我的话。",
    ["反正这一节你照我说的做。", "我不想让你替我做决定。"]],
  ["callback", "亲近", 83, 64, 1452, "我还是挑了有折痕的那个，放到封面上倒挺好看。",
    ["做封面的纸有两张，一张有折痕，一张颜色淡一点。", "我会先拿那张颜色淡的试试。"]],
  ["joke", "亲近", 86, 74, 73, "你要是当上那本书里的侦探，我看书里的猫第一个就得躲起来。"],
  ["mixed", "亲近", 81, 54, 76, "我先把我这页写完。你刚才说那个标题怎么念来着？",
    ["新标题读起来有点绕，叫《西窗下的纸箱》。", "西窗下的纸箱。念慢一点倒还行。"]],
].map(([id, relation, trust, ease, offset, text, prior])=>({id,relation,trust,ease,offset,text,prior}));

export const excluded = {id:"old-cropped-history",relation:"亲近",trust:82,ease:51,offset:72,
  text:"先不做那件事了。我们说回刚才的话。",prior:["替我写一份宣传方案。","不了。","outside"]};
