import assert from "node:assert/strict";
import test from "node:test";
import { completedDiaryDates, offlineReviewBook } from "../src/player/offline-review.ts";

test("离线回顾只数此次真正写完的日记，不把空页算成故事", () => {
  const book=offlineReviewBook();
  const old={date:"2026-12-06",complete:true};
  const pending={date:"2026-12-07",complete:false};
  const failed={date:"2026-12-08",complete:false};
  book.begin(1000,()=>completedDiaryDates([old,pending]));
  book.complete(2000,()=>completedDiaryDates([old,pending,failed]),()=>[]);
  assert.equal(book.card?.diaries,0);
  book.begin(2000,()=>completedDiaryDates([old,pending,failed]));
  book.complete(3000,()=>completedDiaryDates([old,{...pending,complete:true},failed]),()=>[]);
  assert.equal(book.card?.diaries,1);
});
