import assert from "node:assert/strict";
import test from "node:test";
import { edges, places } from "../src/content/town/map.ts";
import {
  pointOnTownRoad, SCHOOL_BOUNDS, TOWN_BOUNDS, TOWN_ROADS, TOWN_SITES, townRoad,
  type MapBox, type MapPoint,
} from "../src/player/town-map-layout.ts";

const inside = (p: MapPoint, b: MapBox) => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;

function near(a: MapPoint | undefined, b: MapPoint | undefined, context: string) {
  assert.ok(a && b, context);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.1, context);
}

test("全镇每条步行边只画一次，双向端点和所需分钟与正式生活网络完全一致", () => {
  const directed = (from: string, to: string, minutes: number) => `${from}/${to}/${minutes}`;
  const drawn = TOWN_ROADS.flatMap(({from, to, minutes}) => [directed(from, to, minutes), directed(to, from, minutes)]);
  assert.deepEqual(drawn.sort(), edges.map(e => directed(e.from, e.to, e.minutes)).sort());

  const destinations = new Set(edges.map(edge => edge.to));
  assert.ok(!destinations.has("residential"), "居住区是区域，不是步行的目的地");
  const points = [...destinations].map(id => {
    const site = TOWN_SITES[id];
    assert.ok(site && inside(site.point, TOWN_BOUNDS) && inside(site.label, TOWN_BOUNDS), id);
    if (id === "school" || places[id]?.parent === "school") assert.ok(inside(site.point, SCHOOL_BOUNDS), id);
    return `${site.point.x}/${site.point.y}`;
  });
  assert.equal(new Set(points).size, destinations.size, "不同目的地各有独立的位置");
  assert.equal(townRoad("park", "classroom"), undefined);
  assert.equal(pointOnTownRoad("park", "classroom", 0.5), undefined);
});

test("方向反转时澪沿同一条路经过同一点，每一段都从真实起点走到真实终点", () => {
  for (const {from, to, path} of TOWN_ROADS) {
    const start = TOWN_SITES[from]!.point, end = TOWN_SITES[to]!.point;
    const context = `${from} → ${to}`;
    assert.equal(townRoad(from, to)?.path, path);
    assert.equal(townRoad(to, from)?.path, path);
    near(pointOnTownRoad(from, to, 0), start, context);
    near(pointOnTownRoad(from, to, 1), end, context);
    near(pointOnTownRoad(from, to, -0.01), start, context);
    near(pointOnTownRoad(to, from, 1.01), start, context);
    for (const progress of [0.2, 0.5, 0.8]) {
      const forward = pointOnTownRoad(from, to, progress);
      near(forward, pointOnTownRoad(to, from, 1 - progress), context);
      assert.ok(forward && Math.hypot(forward.x - start.x, forward.y - start.y) > 1, context);
      assert.ok(Math.hypot(forward.x - end.x, forward.y - end.y) > 1, context);
    }
  }
});
