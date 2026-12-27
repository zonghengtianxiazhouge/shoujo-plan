// Fresh game inputs, never a player's storage or a paid response. A pair
// sees one frozen town including the same last (offline) utterance.
import assert from "node:assert/strict";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { supportActions } from "../../src/content/town/interventions.ts";
import { promises, scrapbookReader } from "../../src/player/scrapbook.ts";
import { at,latestTurn,meetVoice,moment,playUntil,scenarioTown as town,errands } from "./lived-stories.ts";
import { bookmarkPages } from "./bookmark.ts";

export const milkReport="下回再买草莓牛奶，记得告诉我花了多少钱。";

export const worldFor=(which:string)=>["help","alone","ordinary","unmarked","beforeSecond","returned","heardPrice","reading","again","guesses","waiting","clue","folded","battery"].includes(which)?errands:town;

export async function aftertalkFixture(which:string){
  if(["guesses","waiting","clue","folded"].includes(which)){
    for await(const page of bookmarkPages())if(page.id===which)return page.snapshot;
    throw Error("Missing bookmark page: "+which);
  }
  if(which==="battery"){
    const {e,s,until}=await playUntil("book");
    try{
      await until(at(7,18,39));await s.say("夹张书签，下次和我讲讲。");
      await until(at(7,21,2));await s.say("也许门铃是用电池的。",moment(e,"book-marked")!.id);
      return e.snapshot();
    }finally{s.close();}
  }
  const scene=which==="monday"?await playUntil("sheet"):
    which==="together"?await playUntil("lunch"):(()=>{
      const def=worldFor(which);
      const e=def.start(20261206);const s=bindMioSession(e,def);return {e,s,until:(time:number)=>s.advance(time-e.nowMs)};
    })();
  const {e,s,until}=scene;
  const must=(tag:string)=>assert.ok(moment(e,tag),tag);
  try{
    switch(which){
      case "teacherMiss":{
        const read=scrapbookReader(e);
        const wish=(text:string)=>s.submit("player-"+e.historySize,text);
        await meetVoice(e,s);
        for(let day=1;day<=6;day++){
          await until(at(6+day,18));
          if(day===4)assert.equal((await wish("给澪 205 元")).status,"applied");
        }
        for(const key of ["teacher","family"] as const)
          assert.equal((await wish(supportActions[key].label)).status,"registered");
        await s.advance(60000);
        const point=(what:string)=>read.opportunities().find(o=>o.title===what)!.steps[0]!.id;
        await s.say("电话打完告诉我一声。",point("给家里打电话"));
        await s.say("等你和班主任聊完了再告诉我。",point("去找班主任谈分组"));
        await until(at(12,19,37));
        const {sendLifeInput}=await import("../../src/life/runtime.ts");
        sendLifeInput(e,{type:"environment",place:"library",closed:true});
        await until(at(15,18));
        assert.deepEqual(promises(read()).map(m=>m.ribbon.kind),["没能成行","有了下文"]);
        break;
      }
      case "unmarked":
        await until(at(12,14,6));must("happening-tried-milk");
        break;
      case "beforeSecond":
      case "returned":
      case "heardPrice":
        await meetVoice(e,s);
        await until(at(8,18,14));
        await s.say("你买的草莓牛奶多少钱？");
        assert.match(latestTurn(e).reply!.text,/4 块/);
        await s.say(milkReport);
        assert.equal(latestTurn(e).reply?.takeIdea,true);
        await until(at(12,13,44));
        if(which==="beforeSecond")break;
        await until(at(12,14,6));
        if(which==="heardPrice")await until(at(12,18,20));
        break;
      case "ordinary":
        await until(at(8,18,14));must("happening-tried-drink-milk");
        break;
      case "monday":
        await until(at(16,16,32));must("sheet-stopped");
        await s.say("她怎么走了？");
        await s.say("找个时间再约莉奈一起核对分工吧。");
        await until(at(18,16,45));must("work-split-signed");
        await s.say("莉奈那栏写的什么？");
        await s.say("给下次留张便签，写上「下回照着它来」吧。");
        await s.say("有进展再跟我说吧。");
        await until(at(21,10,56));must("pact-in-class");
        await s.say("表用上了吗？",moment(e,"pact-in-class")!.id);
        assert.match(latestTurn(e).reply!.text,/图表不用我画/);
        break;
      case "together":
        await until(at(7,13,12));must("lunch-apart");
        await s.say("要不要约千夏一起吃午饭？");
        await until(at(8,13,10));must("lunch-sat");
        await s.say("千夏呢？",moment(e,"lunch-sat")!.id);
        break;
      case "groceries":
      case "supper":
      case "dishes":
        await until(at(7,16,25));must("happening-tried-pantry");
        await s.say("食材买来了吗？");
        if(which==="groceries")break;
        await s.say("给下次留张便签，写上「少切一点」吧。");
        await s.say("有进展再跟我说吧。");
        await until(at(7,18,10));must("happening-tried-cook");
        if(which==="dishes")await until(at(7,18,25));
        break;
      case "help":
      case "alone":
        await until(at(7,19,20));must("study-outline");
        await s.say("那道题怎么了？");
        await s.say("给下次留张便签，写上「别急着翻答案」吧。");
        await s.say("明天带着那道题去问老师吧。");
        await until(at(8,17,10));must("study-help");
        if(which==="alone"){await until(at(8,18,30));must("study-retried");}
        else assert.ok(!moment(e,"study-retried"));
        break;
      case "moved":
      case "drawn":
        await until(at(6,21,22));
        await s.say("刚才在画画呀？");
        await s.say("明天给画画留点时间吧。");
        await s.say("几点画画？");
        await until(at(7,16,5));must("happening-changed-sketch");
        if(which==="drawn"){await until(at(7,18,10));must("happening-done-sketch");}
        else assert.ok(!moment(e,"happening-done-sketch"));
        break;
      case "reading":
      case "again":
        await until(at(10,7,20));must("happening-tried-read");
        if(which==="reading")break;
        await s.say("要不约诗织交换一下读书笔记吧。");
        await until(at(11,16,59));must("shared-notes");
        await s.say("和诗织交换笔记了吗？");
        await until(at(12,14,20));must("happening-agreed-shared-reading-shiori");
        break;
      default:throw Error("Unknown aftertalk fixture: "+which);
    }
    return e.snapshot();
  }finally{s.close();}
}
