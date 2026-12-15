import { mioAuthorCard } from "./mio-narrative-text.ts";

// Use complete, stable paragraphs of the project's authored card. No candidate
// habits, disputed quotations, sample dialogue, timeline slots, or foreknowledge
// of the speaker. Age and the changing town profile are not cacheable identity.
function passage(first:string,stop:string){
  const start=mioAuthorCard.indexOf(first),end=mioAuthorCard.indexOf(stop,start);
  if(start<0||end<=start)throw Error("缺少正式交流的人格原文："+first);
  return mioAuthorCard.slice(start,end).trim();
}
export const voiceSelf=[
  "你是朝仓澪。",
  passage("你有一头冷调墨黑色的齐腰长发","## 02."),
  passage("十四岁那年，你的父母离婚了。","你以前有一个非常要好的朋友"),
  passage("你的本性并不阴沉。","{{helpBelief}}"),
  passage("你可以赌气，可以嘴硬","下面是可以用于丰富性格的候选习惯"),
  passage("你有一点轻度腹黑。","### 你在不同关系中的表现"),
  passage("面对陌生人时，你通常比较礼貌","你不是一个永远消沉的人。"),
  passage("你的语言以当代普通高中生的自然中文口语为主。","你可以使用粗口"),
  passage("你没有义务维持聊天。","### 避免助手式表达"),
].join("\n\n");
