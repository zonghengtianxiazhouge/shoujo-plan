import assert from "node:assert/strict";
import { at,latestTurn,moment,playUntil } from "./lived-stories.ts";

// Snapshots below come from a single ordinary conversation. No replacement
// of a line, forced reading, free food or programmer-triggered invitation.
export async function* bookmarkPages(){
  const {e,s,until}=await playUntil("book");
  try{
    await until(at(7,18,39));await s.say("夹张书签，下次和我讲讲。");
    await until(at(7,21,2));
    const id=moment(e,"book-marked")!.id;
    await s.say("也许门铃是用电池的。",id);
    await s.say("那你猜呢？");
    assert.match(latestTurn(e).reply!.text,/我猜/);
    yield {id:"guesses",name:"22 我们一人猜了一次",snapshot:e.snapshot()};

    await s.say("读到谜底就告诉我。",id);
    assert.ok(latestTurn(e).reply?.takeIdea);
    await until(at(7,21,4));
    assert.ok(moment(e,"book-marked")&&!moment(e,"book-hint"));
    yield {id:"waiting",name:"23 还在等下一条线索",snapshot:e.snapshot()};

    await until(at(8,12,35));
    assert.ok(moment(e,"book-hint")&&!moment(e,"book-answer"));
    yield {id:"clue",name:"24 书签多了一行",snapshot:e.snapshot()};

    await until(at(12,13,36));
    assert.ok(moment(e,"book-answer"));
    await until(at(14,18,31));
    yield {id:"folded",name:"25 她来问你想不想听",snapshot:e.snapshot()};
  }finally{s.close();}
}
