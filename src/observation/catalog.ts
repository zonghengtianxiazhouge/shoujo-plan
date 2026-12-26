import type { Light, Pose, SceneKey } from "./types.ts";

type Activity = { label: string; pose: Pose; line: string };
// These captions and poses belong to the standalone campus preview.
declare const __SHOUJO_DESKTOP__:boolean;
export const activities: Readonly<Record<string, Activity>> =
  typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__ ? {} : {
  homework: { label: "写作业", pose: "write", line: "少女低着头，在摊开的练习册上一行一行地写。" },
  study: { label: "学习", pose: "write", line: "少女坐在课桌前，目光落在翻开的书页上。" },
  read: { label: "看书", pose: "read", line: "少女捧着书，目光沿着一行行文字慢慢往下移。" },
  walk: { label: "步行", pose: "walk", line: "少女沿着小路往前走，裙摆随着步子轻轻晃动。" },
  eat: { label: "吃饭", pose: "eat", line: "少女在桌边坐好，低头吃着面前的饭。" },
  drink: { label: "喝水", pose: "drink", line: "少女拿起杯子，慢慢喝了几口水。" },
  sleep: { label: "睡觉", pose: "sleep", line: "少女躺在床上，闭着眼睛，胸口随着呼吸轻轻起伏。" },
  idle: { label: "发呆", pose: "stand", line: "少女安静地待着，暂时没忙别的事。" },
  shop: { label: "买口粮", pose: "browse", line: "少女站在柜台前，挑选要买的口粮。" },
  steady: { label: "歇一会儿", pose: "stand", line: "少女停下手里的事，在原地歇了一会儿。" },
  "book-browse": { label: "挑书", pose: "browse", line: "少女在书架前停住，目光顺着书脊扫过去。" },
  "return-notebook": { label: "还笔记", pose: "stand", line: "少女正在归还笔记本。" },
  "divine-chat": { label: "和你说话", pose: "talk", line: "少女正在回应你的话。" },
  "friend-talk": { label: "和同学说话", pose: "talk", line: "少女正在和同学说话。" },
};
export const lightNames: Record<Light, string> = { morning: "晨光", day: "日光", evening: "暮色", night: "夜色" };
export const sceneKeys: Readonly<Record<string, SceneKey>> = { room: "room", classroom: "classroom", street: "street", shop: "shop" };
// Only claims that the girl can put into her own words. No raw tag fallback.
const shareable: Readonly<Record<string, string>> = {
  "notebook-lent": "笔记本已经借出去了。", "notebook-returned": "借出去的笔记本还回来了。",
  "class-canceled": "学校停课了。", "teacher-accepted": "老师听了那次说明。", "teacher-warned": "老师开口提醒了几句。",
  "bookstore-promised": "去书店的事约好了。", "bookstore-visited": "书店的约定兑现了。", "bookstore-absent": "那次书店的约没能赴成。",
};
const sourceWords:Readonly<Record<string,string>>={notified:"收到消息说，",told:"我听人说，",witnessed:"我当时看见，",experienced:"我记得，"};
export function sharedWords(value:unknown):string|undefined {
  if(!value||typeof value!=="object"||!("tag" in value)||!("channel" in value))return;
  const {tag,channel}=value;
  if(typeof tag==="string"&&Object.hasOwn(shareable,tag)&&typeof channel==="string"&&Object.hasOwn(sourceWords,channel))
    return sourceWords[channel]!+shareable[tag]!;
}
