import { playerFixture } from "./player-fixture.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { directPower } from "../src/divine/runtime.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { MINUTE } from "../src/life/types.ts";
import { TOWN_SITES } from "../src/player/town-map-layout.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import { townAfterGoodEnd } from "../tests/fixtures/town-save-cases.ts";
import { createFixture, go, loadFile, manualSave, settings } from "./frontend-browser.mjs";

const svg = page => page.locator("#town-map-svg");
async function district(page,id) {
  const button=page.locator('[data-district="'+id+'"]');
  if(await button.isVisible())await button.click();
  else await page.locator("#town-map-region").selectOption(id);
  assert.equal(await button.getAttribute("aria-pressed"),"true");
}
const marker = page => page.locator("#town-map-mio");
const detail = page => page.locator("#town-map-detail");
const place = (page, id) => svg(page).locator('[data-map-place="' + id + '"]');
const camera = page => svg(page).evaluate(el => {
  const { x, y, width, height } = el.viewBox.baseVal;
  return { x, y, width, height };
});
const position = page => marker(page).evaluate(el => {
  const { e: x, f: y } = el.transform.baseVal.getItem(0).matrix;
  return { x, y };
});
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function checkPosition(actual, expected, label) {
  assert.ok(distance(actual, expected) < 1.5, label + " " + JSON.stringify({ actual, expected }));
}

async function visibleCenter(surface) {
  await surface.scrollIntoViewIfNeeded();
  return surface.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { x: (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2,
      y: (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2 };
  });
}

async function explore(page, screenshot) {
  await page.locator("#clock-pause").click();
  const saved = await manualSave(page);
  await go(page, "town");
  const town = officialTown();
  const publicIds = [...new Set(town.config.life.edges.map(e => e.to))].sort();
  const drawn = await svg(page).locator("[data-map-place]").evaluateAll(nodes => nodes.map(n => n.getAttribute("data-map-place")));
  assert.deepEqual(drawn.filter(id => id !== "residential").sort(), publicIds, "分区以外的每个地点均可点选");
  checkPosition(await position(page), TOWN_SITES.room.point, "周日晚澪在公寓");
  await screenshot(page, "town-desktop");

  const search = page.locator("#town-search");
  assert.equal(await page.locator("#town-map-locate").getAttribute("aria-label"), "澪的位置");
  assert.equal(await page.locator("#town-map-locate").innerText(),"定位澪");
  assert.doesNotMatch(await page.locator("#page-town").innerText(), /拖动地图/);
  assert.match(await page.locator("#leaf-foot").innerText(),/拖动地图/);
  const result = page.locator("#town-map-results button");
  for (const text of ["普通小说", "35 元", "晨读", "明天", "图书管理员", "购买生活用品", "30 平方米", "07:00"]) {
    await search.fill(text);
    assert.equal(await result.count(), 0, text + " 不是地点名称");
    assert.equal(await page.locator(".town-map-result-status").innerText(), "没有找到这个地点。");
  }
  await search.fill("书店");
  assert.equal(await result.count(), 1);
  assert.equal(await result.getAttribute("data-map-result"), "bookstore");
  await result.press("Enter");
  assert.equal(await detail(page).innerText(), "镇上书店");
  // Cover every place, including private homes and empty district cards, not just selected examples.
  const uses = { room: "居住与休息。私人住所", classroom: "学习", canteen: "获取食物。暂未开放", field: "体育运动",
    library: "阅读与自习。暂未开放", convenience: "购买生活用品", park: "散步与休闲", cafe: "用餐与休闲",
    rooftop: "暂未开放", "chinatsu-home": "私人住所", "rina-home": "私人住所", "shiori-home": "私人住所" };
  for (const id of drawn) {
    const label = await place(page, id).getAttribute("aria-label");
    await search.fill(label);
    await search.press("Enter");
    assert.equal(await detail(page).locator("h2").innerText(), label);
    assert.equal(await detail(page).locator(".town-map-detail-body").innerText(), uses[id] ?? "", id);
  }
  await search.fill("");
  await district(page,"residential");
  await place(page, "chinatsu-home").focus();
  await page.keyboard.press("Enter");
  assert.match(await detail(page).locator("h2").innerText(), /千夏的家/);
  const privateHome = await detail(page).innerText();
  assert.match(privateHome, /私[人宅]/);
  assert.doesNotMatch(privateHome, /整理笔记和作业|靠在沙发上休息|班主任|书店值班员/);
  await settings(page, "general");
  await page.locator("#transparent-mode").check();
  await go(page, "town");
  assert.equal(await detail(page).innerText(), privateHome, "通透模式下地图仍只显示公开的地点信息");
  await detail(page).locator("h2").focus();
  await page.keyboard.press("Escape");
  assert.ok(!await detail(page).isVisible());
  assert.ok(await place(page, "chinatsu-home").evaluate(el => el === document.activeElement));
  await settings(page, "general");
  await page.locator("#transparent-mode").uncheck();
  await go(page, "town");

  await page.locator("#town-map-fit").click();
  const fitted = await camera(page);
  await page.locator("#town-map-zoom-in").click();
  const zoomed = await camera(page);
  assert.ok(zoomed.width < fitted.width);
  const { x, y } = await visibleCenter(svg(page));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 85, y - 16, { steps: 8 });
  await page.mouse.up();
  assert.equal(await page.locator("#player").getAttribute("data-page"), "town");
  const moved = await camera(page);
  assert.ok(distance(moved, zoomed) > 1, "拖动已放大的地图会平移视口");
  assert.equal(moved.width, zoomed.width);
  await page.mouse.wheel(0, -120);
  await page.clock.runFor(500);
  assert.ok((await camera(page)).width < moved.width);

  await district(page,"school");
  for (const [id, name] of [["school", "学校正门"], ["rooftop", "教学楼天台"]]) {
    await svg(page).locator('[data-map-building="' + id + '"]').click();
    assert.equal(await detail(page).locator("h2").innerText(), name);
    await district(page,"school");
  }
  await svg(page).locator('[data-map-building="library"]').click();
  assert.match(await detail(page).locator("h2").innerText(), /学校图书馆/);
  assert.doesNotMatch(await detail(page).innerText(), /学校图书管理员|班主任/);
  assert.equal(await page.locator(".map-access time").innerText(),"07:55 – 17:30");
  assert.match(await page.locator(".map-links button").innerText(),/学校正门\s*3 分钟/);
  await screenshot(page, "school-desktop");
  const school = await camera(page);
  assert.ok(school.width < fitted.width);
  await go(page, "observe");
  await go(page, "town");
  assert.deepEqual(await camera(page), school);
  assert.match(await detail(page).locator("h2").innerText(), /学校图书馆/);
  await page.locator("#town-map-locate").click();
  const located = await camera(page), home = TOWN_SITES.room.point;
  assert.ok(home.x >= located.x && home.x <= located.x + located.width && home.y >= located.y && home.y <= located.y + located.height);
  assert.notDeepEqual(located, school);
  assert.equal(await manualSave(page), saved, "地图操作不能改变暂停存档、随机状态或任务队列");
}

async function activeRoadPoint(page, from, to, progress) {
  const line = page.locator('#town-map-route path[data-from="' + from + '"][data-to="' + to + '"], ' +
    '#town-map-route path[data-from="' + to + '"][data-to="' + from + '"]');
  assert.equal(await line.count(), 1, "当前一段有唯一一条高亮路");
  return line.evaluate((path, { start, progress }) => {
    const length = path.getTotalLength(), first = path.getPointAtLength(0), last = path.getPointAtLength(length);
    const fromFirst = Math.hypot(first.x - start.x, first.y - start.y) < Math.hypot(last.x - start.x, last.y - start.y);
    const { x, y } = path.getPointAtLength(length * (fromFirst ? progress : 1 - progress));
    return { x, y };
  }, { start: TOWN_SITES[from].point, progress });
}

export async function surveyedMap(page,screenshot,mobile=false) {
  const town=officialTown(),e=town.start(undefined,"aoniwa");
  const sample=town.restore(e.snapshot());
  sample.advanceVirtual(3*24*60*MINUTE);
  const walk=sample.snapshot().journal.find(r=>r.id==="life.action"&&r.payload.phase==="start"&&
    r.payload.actor==="lead"&&r.payload.place==="classroom"&&["rooftop","canteen","library"].includes(r.payload.destination));
  assert.ok(walk);
  e.advanceVirtual(walk.atMs-e.nowMs+Math.round(walk.payload.route.travelMinutes*MINUTE*.5));
  assert.equal(observeWorld(e,town.config.life).town.journey.nodes[0],"classroom");
  e.setPaused(mobile);
  await loadFile(page,writeManualSave(e.snapshot()));
  await go(page,"town");
  const at=s=>page.locator("#leaf "+s);
  const ready=async()=>{
    await page.clock.runFor(100);
    // The fixture's page clock is frozen; decode events schedule a new frame.
    const until=Date.now()+10000;
    while(!await at("#terrain[data-ready=true]").isVisible()){
      if(Date.now()>until)throw Error(await at(".map-error").textContent()||"离线图层未载入");
      await page.clock.runFor(65);
    }
  };
  const click=async s=>{await at(s).click();await ready()};
  const key=async k=>{await page.keyboard.press(k);await page.clock.runFor(100)};
  const right=async()=>{await page.mouse.click(133,211,{button:"right"});await page.clock.runFor(100)};
  const zone=()=>page.locator("#leaf").getAttribute("data-zone");
  const now=()=>page.locator("#time").getAttribute("datetime");
  const zoom=async()=>Number(await at("#zoom-scale").inputValue());
  const time=await now();
  await ready();
  const {width,height}=page.viewportSize();
  assert.deepEqual(await at("#terrain").boundingBox(),{x:0,y:0,width,height});
  assert.equal(await at("[data-district]:visible").count(),6);
  assert.equal(await at(".poi:visible").count(),0);
  assert.equal(await page.locator(".map-links:visible").count(),0);
  await screenshot(page,mobile?"new-town-phone":"new-town");
  await click(".find-me");
  const mark=await at(".mio-pin").boundingBox();
  assert.ok(mark&&Math.abs(mark.x+mark.width/2-width/2)<1&&Math.abs(mark.y+mark.height/2-height/2)<1,"实拍位置是定位后的地图中心");
  assert.equal(await zone(),"campus");
  if(mobile){
    const session=await page.context().newCDPSession(page);
    const touch=(type,dx=0)=>session.send("Input.dispatchTouchEvent",{type,
      touchPoints:dx?[-1,1].map((d,i)=>({id:i+1,x:width/2+d*dx,y:height/2})):[]});
    try{
      const before=await zoom();
      await touch("touchStart",41);await touch("touchMove",72);await touch("touchEnd");await ready();
      assert.ok(await zoom()>before,"双指放大教学楼");
      await page.clock.runFor(400);
    }finally{await session.detach()}
  }else{
    const before=await zoom();
    await page.mouse.move(716,419);await page.mouse.wheel(0,-80);
    await ready();assert.ok(await zoom()>before);
    await page.mouse.down();await page.mouse.move(843,373,{steps:5});await page.mouse.up();await ready();
    assert.ok((await at(".mio-pin").boundingBox()).x>mark.x+69);
    await key("0");
    assert.equal(await zone(),"all");
  }
  await click(".pick-zone");await click('[data-zone="campus"]');
  await at('.poi[data-spot="schoolhouse"]').press("Enter");await ready();
  assert.equal(await at(".floors [data-room]").count(),6);
  await click('[data-room="classroom"]');
  assert.match(await at("#address h2").innerText(),/高二教室/);
  assert.match(await at(".whereabouts").innerText(),/二楼/);
  assert.equal(await at(".directions").count(),0,"正式游戏只看位置，不命令澪赶路");
  assert.doesNotMatch(await at("#address").innerText(),/步行|米/);
  const card=await at("#address").boundingBox();
  assert.ok(card.x>=0&&card.x+card.width<=width+1&&card.y>=0&&card.y+card.height<=height+1);
  await screenshot(page,mobile?"school-lunch-phone":"school-lunch");
  await right();assert.equal(await at("#address h2").innerText(),"教学楼");
  await key("Escape");assert.equal(await at("#address").isVisible(),false);
  await click(".pick-zone");await right();assert.equal(await zone(),"campus");
  if(!mobile){
    await click(".pick-zone");await click('[data-zone="homes"]');await click('[data-spot="bakery"]');
    assert.equal(await at("#address h2").innerText(),"小麦之家面包房");
    assert.equal(await at(".hours time").innerText(),"07:00 – 18:00");
    await screenshot(page,"bakery");await right();
  }
  await page.clock.fastForward(95000);
  assert.equal(await now(),time,"查地图、点楼层不推进游戏");
  await right();assert.equal(await zone(),"all");
  await right();
  assert.equal(await page.locator("#leaf").isVisible(),false);
  await page.clock.fastForward(95000);
  assert.equal((await now())===time,mobile,"关图恢复之前的运行或暂停状态");
}

async function walkToSchool(page, screenshot) {
  const town = officialTown(), simulation = town.start();
  simulation.advanceVirtual(813 * MINUTE);
  simulation.setRate("online", 60);
  simulation.setPaused(true);
  await loadFile(page, writeManualSave(simulation.snapshot()));
  await go(page, "town");
  checkPosition(await position(page), TOWN_SITES.street.point, "走了三分钟，刚到居民街道");
  assert.match(await page.locator("#town-map-position").innerText(), /居民街道/);
  assert.match(await page.locator("#town-map-position").innerText(), /学校正门/);
  await marker(page).press("Enter");
  assert.equal(await detail(page).locator("h2").innerText(), "在途中");
  assert.equal(await detail(page).locator(".town-map-detail-body").innerText(), "目的地：高二教室");
  await page.keyboard.press("Escape");
  await go(page, "observe");
  await page.locator("#clock-pause").click();
  await go(page, "town");
  const school = place(page, "school");
  await school.focus();
  const focused = await school.elementHandle();
  const before = await camera(page);
  await page.clock.runFor(6_000);
  const midpoint = await position(page);
  checkPosition(midpoint, await activeRoadPoint(page, "street", "school", 0.5), "十二分钟路段的第六分钟");
  assert.deepEqual(await camera(page), before);
  assert.ok(await focused.evaluate(n => n === document.activeElement), "连续刷新保留键盘焦点");
  assert.equal(Date.parse(await page.locator("#time").getAttribute("datetime")), simulation.nowMs + 6 * MINUTE);
  await go(page, "observe");
  await page.locator("#clock-pause").click();
  await go(page, "town");
  await page.clock.runFor(3_000);
  assert.deepEqual(await position(page), midpoint);
  await screenshot(page, "school-walk");
  const saved = await manualSave(page);
  await go(page, "observe");
  await page.locator("#clock-pause").click();
  await go(page, "town");
  await page.clock.runFor(6_000);
  checkPosition(await position(page), TOWN_SITES.school.point, "路段交界处连续进入校门");
  await page.clock.fastForward(40_000);
  checkPosition(await position(page), TOWN_SITES.classroom.point, "到校后回到教室地点");
  assert.equal(await marker(page).getAttribute("data-location"), "classroom");
  await district(page,"school");
  await place(page, "classroom").press("Enter");
  assert.equal(await detail(page).locator(".town-map-detail-body").innerText(), "学习");
  assert.doesNotMatch(await detail(page).innerText(), /班主任|书店值班员|同场/);
  await place(page, "canteen").press("Enter");
  assert.match(await detail(page).innerText(), /未开放/);
  assert.doesNotMatch(await detail(page).innerText(), /班主任|食堂值班员/);
  await loadFile(page, saved);
  await go(page, "town");
  checkPosition(await position(page), midpoint, "手动读档恢复同一段路的同一点");
  assert.equal(await page.locator("#clock-pause").getAttribute("aria-pressed"), "true");
}

async function extendedTown(page, engine) {
  directPower(engine, "map-annex", { operations: [
    { op: "place", id: "map-annex", via: "park", minutes: 4, label: "幕后港灯" },
    { op: "chain.create", id: "sealed-parcel", version: 1, deadline: 60, steps: [
      { kind: "occasion", start: 30, end: 45, effects: [{ type: "resource", actor: "lead", key: "cny", delta: 11 }] },
    ] },
  ] });
  engine.setPaused(true);
  await loadFile(page, writeManualSave(engine.snapshot()));
  await go(page, "town");
  const search = page.locator("#town-search");
  await search.fill("幕后港灯");
  assert.equal(await page.locator("#town-map-results button").count(), 0, "幕后登记的标签不能通过搜索查到");
  await search.fill("新地点");
  await page.locator('[data-map-result="map-annex"]').click();
  assert.match(await detail(page).locator("h2").innerText(), /新地点/);
  assert.equal(await detail(page).locator(".town-map-detail-body").innerText(), "这个地点还没有标在地图上。");
  assert.doesNotMatch(await detail(page).innerText(), /步行可达|分钟/);
  assert.doesNotMatch(await page.locator("#page-town").textContent(), /幕后港灯|sealed-parcel/);
}

async function sceneShortcut(page) {
  const school = officialTown().start(undefined, "school");
  school.setPaused(true);
  await loadFile(page, writeManualSave(school.snapshot()));
  await go(page, "observe");
  const target = page.locator("#watch-target"), placeButton = page.locator("#place-map");
  for (const name of ["高二教室", "千夏"]) {
    await target.click();
    await page.locator("[data-watch]").filter({ hasText: name }).click();
    const watching = await target.innerText(), label = await placeButton.innerText();
    assert.ok(watching.includes(name));
    await placeButton.click();
    // On a journey the street card is the next stop, not the full route label.
    const stop = label.split(" → ").at(-1);
    assert.equal(await detail(page).locator("h2").innerText(), stop);
    checkPosition(await position(page), TOWN_SITES.room.point, "查看他处没有移动澪");
    await page.keyboard.press("Escape");
    assert.equal(await target.innerText(), watching);
    assert.equal(await placeButton.innerText(), label);
    assert.equal(await placeButton.evaluate(el => el === document.activeElement), true);
  }
}

async function legacyCampus(page) {
  const entry = new URL(await playerFixture());
  for (const mode of ["campus", "mio-campus"]) {
    entry.searchParams.set("mode", mode);
    await page.goto(entry.href);
    await page.locator('button[data-panel="town"]').click();
    const directory = page.locator("#panel-body .listing");
    await directory.waitFor();
    assert.match(await directory.innerText(), /教室/);
    assert.equal(await svg(page).count(), 0);
  }
}

async function touchMap(page, screenshot) {
  await page.locator("#clock-pause").click();
  await go(page, "town");
  await screenshot(page, "town-mobile");
  const { x, y } = await visibleCenter(svg(page));
  const session = await page.context().newCDPSession(page);
  const touch = (type, points) => session.send("Input.dispatchTouchEvent", { type,
    touchPoints: points.map(([x, y], id) => ({ x, y, id: id + 1 })) });
  try {
    const before = await camera(page);
    await touch("touchStart", [[x - 25, y], [x + 25, y]]);
    for (const halfSpan of [34, 46, 58, 72]) await touch("touchMove", [[x - halfSpan, y], [x + halfSpan, y]]);
    await touch("touchEnd", []);
    const zoomed = await camera(page);
    assert.ok(zoomed.width < before.width * 0.9, "双指拉开会放大地图");
    const swipe = async (x, y) => {
      await touch("touchStart", [[x + 59, y]]);
      for (const dx of [34, 2, -30, -68]) await touch("touchMove", [[x + dx, y + 1]]);
      await touch("touchEnd", []);
    };
    await swipe(x, y);
    assert.ok(distance(await camera(page), zoomed) > 1);
    assert.equal(await page.locator("#player").getAttribute("data-page"), "town", "地图上单指和双指都不会翻页");
    await go(page, "diary");
    const center = await visibleCenter(page.locator("#page-diary"));
    await swipe(center.x, center.y);
    assert.equal(await page.locator("#player").getAttribute("data-page"), "diary", "场景版用明示入口，不把阅读手势误当作翻页");
    await page.locator('#scene-sheet .back-menu').tap();
    await page.locator('#folio-menu[open] button[data-page="archive"]').tap();
    await page.locator("#page-archive:not([inert])").waitFor();
    assert.equal(await page.locator("#player").getAttribute("data-page"), "archive", "触屏仍能从日记进入档案");
  } finally { await session.detach(); }

  await page.setViewportSize({ width: 320, height: 568 });
  await settings(page, "appearance");
  await page.locator('label:has(input[name="text-size"][value="large"])').click();
  await go(page, "town");
  const search = page.locator("#town-search");
  await search.fill("居住区");
  await search.press("Enter");
  assert.equal(await detail(page).locator("h2").innerText(), "居住区");
  assert.equal(await detail(page).locator(".town-map-detail-body").innerText(), "");
  const card = await detail(page).boundingBox();
  assert.ok(card && card.x >= 0 && card.x + card.width <= 321, "小屏大字卡片未横向溢出");
  assert.ok(await page.locator("#town-map-detail-title").evaluate(el => el === document.activeElement));
  await page.clock.runFor(1_000);
  assert.equal(await detail(page).locator("h2").innerText(), "居住区");
  await search.fill("商业街口");
  await search.press("Enter");
  assert.equal(await detail(page).locator("h2").innerText(), "商业街口");
  assert.equal(await page.locator(".map-rail").evaluate(el => el.scrollTop), 0, "换地点后应从新卡片标题读起");
}

export async function verifyTownMap(browser, { screenshots = false, goodEnding } = {}) {
  const output = "artifacts/town-map";
  if (screenshots) await mkdir(output, { recursive: true });
  const screenshot = async (page, name) => { if (screenshots) await page.screenshot({ path: output + "/" + name + ".png" }); };
  for (const mobile of [false, true]) {
    const context = await browser.newContext({ offline: true, acceptDownloads: true, timezoneId: "Asia/Hong_Kong",
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: mobile, isMobile: mobile, reducedMotion: "reduce" });
    const requests = [], errors = [];
    context.setDefaultTimeout(12_000);
    context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
    await context.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
    try {
      const page = await createFixture(context);
      if (mobile) {
        await touchMap(page,screenshot);
        await page.setViewportSize({width:390,height:844});
        await surveyedMap(page,screenshot,true);
      }
      else {
        await explore(page, screenshot);
        await surveyedMap(page,screenshot);
        await walkToSchool(page, screenshot);
        await extendedTown(page, goodEnding ?? townAfterGoodEnd(officialTown()));
        await sceneShortcut(page);
        await legacyCampus(page);
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, [], "断网使用地图不需要模型或远程图块");
    } finally { await context.close(); }
  }
  console.log("小镇地图 Chromium 通过桌面、触屏、键盘、存读档、步行实况、公开信息与校园回退测试。");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
  try { await verifyTownMap(browser, { screenshots: process.argv.includes("--screenshots") }); }
  finally { await browser.close(); }
}
