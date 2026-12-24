import type { NarrativeFact } from "../../story/types.ts";
import { bookPrice,weekEnvelope } from "./stock.ts";

// Public sentences describe what a bystander could have seen. The two private
// readings are separate: neither participant inherits the other's explanation.
export type Thread = "sheet" | "book" | "lunch" | "study" | "money" | "exam" | "school" | "friends"
  | `life:${string}` | `story:${string}` | `goal:${string}`;
export type Paper = "draft"|"own"|"both"|"bookmark"|"clue"|"folded"|"budget";
export const mioPart="查资料、整理出处";
export const rinaPart="画图表、排版";
export const bookmarkClue="停电以后，门铃怎么还会响？";
export const bookmarkHint="每次一响就扑向门口的小狗，这回连头都没抬。";
export const bookmarkBack="门铃根本没响。窗边的八哥学了声「叮咚」，又自己接了句「来啦」！";
export type Moment = {
  thread:Thread; line:string; own:string; diary:string; paper?:Paper;
  peer?: {actor:"rina"|"chinatsu"; own:string};
};
const rina=(own:string)=>({actor:"rina",own} as const);
const chinatsu=(own:string)=>({actor:"chinatsu",own} as const);

export const moments = {
  "pact-in-class":{thread:"sheet",paper:"both",line:"上课时，澪把那张有两种笔迹的分工表摊开了。",
    own:"课上我照着那张表，先看自己写的那一栏。",diary:"今天上课，把那张表拿出来了。\n这次，看自己那一栏就好。"},
  "teacher-agreed":{thread:"sheet",line:"澪决定找个课后的空当，单独跟班主任谈谈分组。",
    own:"我打算放学后和班主任谈分组的事。",diary:"想把分组的事单独跟班主任说说。"},
  "teacher-missed":{thread:"sheet",line:"澪这次没能和班主任谈上分组的事。",
    own:"这次没能跟班主任谈分组。",diary:"想说的那件事，今天没跟老师说成。"},
  "sheet-agreed": {thread:"sheet",line:"澪和莉奈约好了，放学后一起核对分工表。",
    own:"我和莉奈约好放学后一起核对分工表。",diary:"跟莉奈约好了，放学后一起把分工对一遍。",
    peer:rina("我和澪约了放学后一起核对分工。")},
  "sheet-passed": {thread:"sheet",line:"这回，澪和莉奈没约成。",
    own:"我和莉奈没约成一起核对分工。",diary:"本来想跟莉奈一起对分工的，没约成。"},
  "sheet-missed": {thread:"sheet",line:"约好的时间过了，两人没能坐下来核对分工。",
    own:"约好核对分工表的那次没能见成。",diary:"约倒是约好了。到头来还是没能一起看那张表。"},
  "sheet-left": {thread:"sheet",line:"分工表还没对完，莉奈就先走了。",
    own:"我和莉奈在教室对分工表。还没对完，她就先走了。我没听到她说为什么。",diary:"分工表还没对完，莉奈就走了。我也没问她为什么。",
    peer:rina("在教室和澪核对分工表的时候，我先走了。表还没核对完。")},
  "sheet-stopped": {thread:"sheet",line:"澪和莉奈在教室对了会儿分工，没能对完。",
    own:"和莉奈核对分工表时，中途停了下来。",diary:"今天跟莉奈一起看了分工表。没对完。",
    peer:rina("我和澪在教室没能核对完分工表。")},
  "sheet-draft": {thread:"sheet",paper:"draft",line:"做完作业，澪把自己的几项另记在了草稿上。",
    own:"做完作业，我把自己负责的几项记在了草稿上："+mioPart+"。还没和莉奈对完。",diary:"怕明天又说不清楚，我先把自己做的那几项记下来了。"},
  "sheet-own": {thread:"sheet",paper:"own",line:"澪写完自己负责的几项，把莉奈那一栏留空了。",
    own:"照我们商量的，我只填了自己那一栏："+mioPart+"。莉奈的留给她自己写。",diary:"写到莉奈那一栏就停笔了。空着也没关系。"},
  "sheet-shown": {thread:"sheet",paper:"own",line:"课上，澪把分工表给莉奈看了。她那一栏还空着。",
    own:"课上我把分工表给莉奈看了。我的部分是"+mioPart+"。她还没填。",diary:"把那张表递给莉奈看了。空着的那一栏，我到底没替她写。",
    peer:rina("课上澪给我看了分工表。她填了自己的部分，我的那一栏还空着。")},
  "sheet-return": {thread:"sheet",line:"这次是莉奈来约澪。两人说好再一起看那张表。",
    own:"莉奈问我，能不能把表再带来一次。我们约好找个放学时间一起看。",diary:"莉奈问我，能不能把那张表再带来一次。空着的那一栏，还真有人惦着。",
    peer:rina("是我先问的，能不能把那张表再带来一次。和澪约好了。")},
  "book-window":{thread:"book",line:"澪出门往书店走去。那本推理小说标价 "+bookPrice+" 元。",
    own:"我想买的那本推理小说要 "+bookPrice+" 元。正往书店去，还没买。",diary:"那本推理小说要 "+bookPrice+" 元。"},
  "book-wait":{thread:"book",paper:"budget",line:"澪到了书店。这一趟，她没买那本小说。",
    own:"我在书店算了一遍，买完就留不够说好的 "+weekEnvelope+" 元饭钱了。这次没买。",diary:"在书店算了一遍。饭钱先留好，书下次再说。"},
  "book-bought": {thread:"book",line:"澪在书店买下了一本小说。",
    own:"我在书店买了本小说。",diary:"买了一本小说。带回去慢慢看。"},
  "book-opened": {thread:"book",line:"澪翻开小说，读了好一会儿。",
    own:"我读了一会儿手边的推理小说。",diary:"今天总算能坐下来读一会儿小说了。"},
  "book-marked": {thread:"book",paper:"bookmark",line:"合上书前，澪在读到的那页夹了张便签。",
    own:"照我们说好的，我在推理小说里夹了张便签，写着「"+bookmarkClue+"」我还没读到答案。",diary:"夹了张便签。说好了，下次从这页聊起。"},
  "book-hint": {thread:"book",paper:"clue",line:"读到小狗那一段，澪把书签抽出来，在问号底下添了一行。",
    own:"又读了几页，书里那声门铃有个地方很奇怪。"+bookmarkHint+"我还没读到谜底。",
    diary:"看到小狗那一句，特地往回翻了两页。前两次门铃响，它明明都跑去门口了。"},
  "book-answer": {thread:"book",paper:"folded",line:"读到门铃那一段的谜底，澪把答案写在书签背面，向里折了一折。",
    own:"我读到门铃的谜底啦。写在书签背面了，你要是还想猜，我就先不翻。",
    diary:"看到谜底，差点就说出来了。\n还是先把纸折起来吧。万一人家还想猜呢。"},
  "lunch-agreed": {thread:"lunch",line:"澪和千夏约好了，午休时在食堂坐一会儿。",
    own:"我和千夏约好了午休在食堂见。",diary:"跟千夏约了在食堂见。上次一起坐是什么时候来着？",
    peer:chinatsu("我和澪约好午休在食堂见。")},
  "lunch-passed": {thread:"lunch",line:"这次午休，澪和千夏没能约到一起。",
    own:"这次没和千夏约成一起过午休。",diary:"想和千夏一起坐坐，没约成。"},
  "lunch-missed": {thread:"lunch",line:"午休的约定没能成行。",
    own:"约了千夏在食堂见，这次没见成。",diary:"说好在食堂碰面的，结果没见着。",
    peer:chinatsu("约了澪在食堂见，这次没见成。")},
  "lunch-short": {thread:"lunch",line:"澪和千夏在食堂坐了一小会儿，就散了。",
    own:"我和千夏在食堂坐了一小会儿，中途就散了。",diary:"跟千夏在食堂只坐了一小会儿。",
    peer:chinatsu("我和澪在食堂坐了一会儿，中途就散了。")},
  "lunch-sat": {thread:"lunch",line:"午休时，澪和千夏又坐在了同一张餐桌旁。",
    own:"午休时又和千夏坐在食堂的同一张桌子旁了。",diary:"今天午休，坐在我对面的又是千夏了。",
    peer:chinatsu("今天午休和澪在食堂坐了一会儿。")},
  "lunch-return": {thread:"lunch",line:"千夏先问起下一次午休。两人又约了食堂的那张桌子。",
    own:"这回是千夏先问的，午休还坐一起吗？我说好。",diary:"我还在想下次怎么开口，千夏倒先问了。就说好了再一起坐坐。",
    peer:chinatsu("我问澪，午休还一起坐吗。她答应了。")},
  "lunch-twice": {thread:"lunch",line:"又一次午休，千夏和澪照约坐到了一起。",
    own:"上次是我问的，这次是千夏。我们今天又坐到了一起。",diary:"又在一起坐了一会儿。两次了。好像没那么怕问下一次了。",
    peer:chinatsu("我约的那一次，澪也来了。")},
} satisfies Record<string,Moment>;
export type MomentTag=keyof typeof moments;
export function moment(tag:string):Moment|undefined {
  return Object.hasOwn(moments,tag)?moments[tag as MomentTag]:undefined;
}
export const momentClaims:Record<string,string>={};
for(const [tag,item] of Object.entries<Moment>(moments)){
  momentClaims[tag]=item.own;
  if(item.peer)momentClaims[tag+"-peer"]=item.peer.own;
}

// A tag on an external graph is not evidence of a witnessed event.
export function publicMoment(f:NarrativeFact) {
  if(f.chain!==null||f.kind!=="objective"||!f.actors.includes("lead"))return;
  const m=moment(f.tag);
  if(m)return {thread:m.thread,line:m.line,...(m.paper?{paper:m.paper}:{})};
  if(f.tag==="campus-incident")return {thread:"sheet" as const,line:"班里再次分组时，澪落了单。"};
  if(f.tag==="teacher-listened")return {thread:"sheet" as const,line:"澪和班主任谈完了最近的分组。"};
  if(f.tag==="friend-heard")return {thread:"lunch" as const,line:"澪和千夏坐下来聊了一次。"};
  if(f.tag==="work-split-signed"&&f.actors.includes("rina"))
    return {thread:"sheet" as const,paper:"both" as const,line:"澪和莉奈写下了各自负责的部分。"};
  if(f.tag==="lunch-apart"){
    const place=f.place==="rooftop"?"天台":f.place==="classroom"?"教室":"食堂";
    return {thread:"lunch" as const,line:"澪在"+place+"吃完了午饭。这回，千夏没在旁边。"};
  }
  if(f.tag==="book-gift")return {thread:"book" as const,line:"同学把一本小说送给了澪。"};
}
