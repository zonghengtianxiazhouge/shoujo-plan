import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { townDirectory } from "../src/player/town-view.ts";

test("学校地点只提示实际未开放，不展示营业表；地图读操作不改变世界", () => {
  const town = officialTown(), engine = town.start();
  const start = engine.nowMs;
  for (const [minutes, closed] of [[779, true], [780, false], [1500, true]] as const) {
    engine.advanceVirtual(start + minutes * MINUTE - engine.nowMs);
    const before = engine.snapshot(), rows = townDirectory(engine, town.config.life);
    assert.deepEqual(engine.snapshot(), before);
    for (const [id, use] of [["classroom", "学习"], ["field", "体育运动"]]) {
      assert.equal(rows.find(p => p.id === id)?.lines, use + (closed ? "。暂未开放" : ""));
    }
    assert.equal(rows.find(p => p.id === "room")?.lines, "居住与休息。私人住所");
    assert.equal(rows.find(p => p.id === "chinatsu-home")?.lines, "私人住所");
    assert.equal(rows.find(p => p.id === "street")?.lines, "");
    assert.doesNotMatch(JSON.stringify(rows), /平方米|明天|设施|普通小说|元|分钟|晨读|\d+:\d+|班主任/);
  }
});
