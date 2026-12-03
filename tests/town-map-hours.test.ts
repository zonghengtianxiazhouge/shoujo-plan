import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { townDirectory } from "../src/player/town-view.ts";

test("教室和操场继承学校开放时间，详情与真实开放边界一致", () => {
  const town = officialTown(), engine = town.start();
  const start = engine.nowMs;
  for (const [minutes, availability] of [[779, "closed"], [780, "open"], [1500, "closed"]] as const) {
    engine.advanceVirtual(start + minutes * MINUTE - engine.nowMs);
    const directory = townDirectory(engine, town.config.life);
    for (const id of ["classroom", "field"]) {
      const entry = directory.find(p => p.id === id)!;
      assert.equal(entry.hours, "07:00–19:00");
      assert.equal(entry.availability, availability);
      assert.doesNotMatch(entry.lines, /全天通行/);
    }
    assert.equal(directory.find(p => p.id === "library")!.hours, "07:55–17:30");
    assert.equal(directory.find(p => p.id === "room")!.hours, "私人住所");
    assert.equal(directory.find(p => p.id === "street")!.hours, "全天通行");
  }
});
