import type { Observation } from "../observation/types.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { icon } from "./icons.ts";
import { element, pageSection, setText } from "./reading-elements.ts";
import { TOWN_BUILDINGS_SVG, TOWN_ROADS_SVG, TOWN_TERRAIN_SVG } from "./town-map-art.ts";
import { pointOnTownRoad, TOWN_BOUNDS, TOWN_REGIONS, TOWN_SITES, townRoad } from "./town-map-layout.ts";
import type { MapBox, MapPoint } from "./town-map-layout.ts";

type MapWorld = Pick<PlayerRuntime, "formal" | "town">;
type PublicPlace = Readonly<{
  id?: string; label: string; lines: string; area?: string; hours?: string; availability?: string;
}>;
type Place = PublicPlace & { id: string };
const regions = [["residential", "居住区"], ["school", "校园"], ["commerce", "商业街"], ["leisure", "休闲区"]] as const;
const liveSelection = Symbol("澪的位置");
const svgNS = "http://www.w3.org/2000/svg";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const middle = (box: MapBox) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string> = {}) {
  const node = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function mapButton(id: string, name: string, glyph: string, caption = "") {
  const button = element("button", "town-map-button");
  button.type = "button";
  button.id = id;
  button.setAttribute("aria-label", name);
  button.title = name;
  button.innerHTML = glyph;
  if (caption) button.append(element("span", "", caption));
  return button;
}

function glyph(path: string) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
}

function makeSearch() {
  const search = element("input", "town-map-search");
  search.id = "town-search";
  search.type = "search";
  search.placeholder = "查找地点";
  search.autocomplete = "off";
  search.setAttribute("aria-label", "查找小镇地点");
  return search;
}

// The older campus saves have their own geography and public catalogue.
function campusDirectory(world: MapWorld, view: () => Observation) {
  const node = pageSection("town");
  const title = element("h2", "", "校园地点"), search = makeSearch();
  const list = element("ul", "town-campus-list");
  list.id = "town-directory";
  const status = element("p", "muted");
  status.setAttribute("role", "status");
  const content = element("div", "town-campus-directory");
  content.append(title, search, status, list);
  node.append(content);
  let key = "";
  function refresh() {
    const query = search.value.trim().toLocaleLowerCase(), current = view().place;
    const places = world.town().filter(p => (p.label + " " + p.lines).toLocaleLowerCase().includes(query));
    const next = JSON.stringify([query, current, places]);
    if (key === next) return;
    key = next;
    setText(status, query ? `找到 ${places.length} 个地点` : "现在在" + current);
    list.replaceChildren(...places.map(p => {
      const item = element("li");
      item.append(element("strong", "", p.label));
      if (p.label === current) item.append(element("span", "here-badge", "在这里"));
      if (p.lines) item.append(element("p", "", p.lines));
      return item;
    }));
  }
  search.addEventListener("input", refresh);
  return { node, refresh, reset() { search.value = ""; key = ""; }, destroy() { search.removeEventListener("input", refresh); } };
}

/** The camera only knows image coordinates. Its scale is CSS pixels per unit of the drawing. */
function createMapCamera(canvas: SVGSVGElement, stage: HTMLElement, livePoint: () => MapPoint | undefined,
  onCamera: (scale: number, minimum: number, maximum: number) => void, onManual: () => void) {
  let width = 0, height = 0, scale = 1, center = middle(TOWN_BOUNDS);
  let framing: MapBox | "initial" | null = "initial";
  const minimum = () => Math.min(width / TOWN_BOUNDS.width, height / TOWN_BOUNDS.height);
  const maximum = () => Math.max(minimum() * 5, 2.25);
  function paint() {
    if (!width || !height) return;
    scale = clamp(scale, minimum(), maximum());
    const w = width / scale, h = height / scale, bounds = TOWN_BOUNDS;
    // At full extent keep the sheet centred. At closer scales keep every edge reachable.
    const px = Math.min(w / 2, bounds.width / 2), py = Math.min(h / 2, bounds.height / 2);
    center = { x: clamp(center.x, bounds.x + px, bounds.x + bounds.width - px),
      y: clamp(center.y, bounds.y + py, bounds.y + bounds.height - py) };
    canvas.setAttribute("viewBox", [center.x - w / 2, center.y - h / 2, w, h].join(" "));
    canvas.style.setProperty("--town-label-scale", String(clamp(0.8 / scale, 0.42, 3.4)));
    canvas.style.setProperty("--town-marker-scale", String(1 / scale));
    canvas.classList.toggle("is-overview", scale < 0.43);
    onCamera(scale, minimum(), maximum());
  }
  function applyFrame() {
    if (framing === "initial") {
      const point = livePoint();
      if (width < 620 && point) {
        scale = Math.max(minimum(), width / 650, height / TOWN_BOUNDS.height);
        center = point;
      } else { scale = minimum(); center = middle(TOWN_BOUNDS); }
    } else if (framing) {
      const padding = framing === TOWN_BOUNDS ? 1 : 0.9;
      scale = Math.min(width / framing.width, height / framing.height) * padding;
      center = middle(framing);
    }
    paint();
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w; height = h;
    applyFrame();
  }
  function frame(box: MapBox | "initial") {
    framing = box;
    if (width && height) applyFrame();
  }
  function locate(point: MapPoint, zoom: boolean, offset = 0) {
    resize();
    if (!width || !height) return;
    framing = null;
    if (zoom) scale = clamp(Math.max(scale, 0.84, minimum() * 1.45), minimum(), maximum());
    center = { x: point.x + offset / scale, y: point.y };
    paint();
  }
  function screenPoint(point: MapPoint) {
    return { x: (point.x - center.x) * scale + width / 2, y: (point.y - center.y) * scale + height / 2 };
  }
  function pan(dx: number, dy: number) {
    framing = null;
    onManual();
    center = { x: center.x - dx / scale, y: center.y - dy / scale };
    paint();
  }
  function zoomAt(factor: number, before = { x: width / 2, y: height / 2 }, after = before) {
    if (!width || !height) return;
    framing = null;
    onManual();
    const next = clamp(scale * factor, minimum(), maximum());
    center = { x: center.x + (before.x - width / 2) / scale - (after.x - width / 2) / next,
      y: center.y + (before.y - height / 2) / scale - (after.y - height / 2) / next };
    scale = next;
    paint();
  }

  const events = new AbortController(), options = { signal: events.signal };
  const pointers = new Map<number, MapPoint>();
  let first: MapPoint | undefined, dragged = false;
  const local = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  function pinchPair() {
    const [a, b] = pointers.values();
    return a && b ? { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : undefined;
  }
  canvas.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const point = local(e);
    if (!pointers.size) { dragged = false; first = point; }
    else dragged = true;
    pointers.set(e.pointerId, point);
    // Capture the original building/label, preserving the target of a genuine click.
    if (e.isTrusted && e.target instanceof Element) e.target.setPointerCapture(e.pointerId);
  }, options);
  canvas.addEventListener("pointermove", e => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const oldPair = pinchPair(), point = local(e);
    pointers.set(e.pointerId, point);
    const pair = pinchPair();
    if (oldPair && pair) {
      if (oldPair.distance > 0 && pair.distance > 0) zoomAt(pair.distance / oldPair.distance, oldPair, pair);
    } else {
      const origin = dragged ? last : first;
      if (!origin || (!dragged && Math.hypot(point.x - origin.x, point.y - origin.y) < 6)) return;
      dragged = true;
      pan(point.x - origin.x, point.y - origin.y);
    }
    canvas.classList.add("is-dragging");
  }, options);
  function release(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (!pointers.size) canvas.classList.remove("is-dragging");
  }
  canvas.addEventListener("pointerup", release, options);
  canvas.addEventListener("pointercancel", release, options);
  canvas.addEventListener("lostpointercapture", release, options);
  canvas.addEventListener("wheel", e => {
    if (!e.deltaY) return;
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
    zoomAt(Math.exp(-clamp(delta, -450, 450) * 0.0026), local(e));
  }, { ...options, passive: false });
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  return { resize, frame, locate, pan, screenPoint, zoomAt, get dragged() { return dragged; },
    destroy() { observer.disconnect(); events.abort(); pointers.clear(); } };
}

function siteLabel(id: string, name: string) {
  const site = TOWN_SITES[id]!;
  const group = svgNode("g", {
    "data-map-place": id, transform: `translate(${site.label.x} ${site.label.y})`,
    role: "button", tabindex: "0", "aria-label": name, "aria-controls": "town-map-detail", "aria-expanded": "false",
    class: "town-map-site" + (regions.some(([key]) => key === id) ? " town-map-major" : ""),
  });
  const label = svgNode("g", { class: "town-map-paper-label" });
  const width = [...name].length * 17 + 13;
  const plate = svgNode("rect", { x: String(-width / 2), y: "-13", width: String(width), height: "26", rx: "5" });
  const text = svgNode("text", { "text-anchor": "middle", dy: ".34em" });
  text.textContent = name;
  label.append(plate, text); group.append(label);
  return group;
}

// A paper pin with Mio's cool black hair and mismatched eyes. The tip marks her actual position.
const mioPin = `<g class="town-map-pin-art">
  <ellipse cx="0" cy=".5" rx="6.5" ry="2.4" fill="#613a2c" opacity=".24"/>
  <path d="M0 0C-2.8-4.1-15-13.7-15-23a15 15 0 1 1 30 0C15-13.7 3-4 0 0Z" fill="#ae574e" stroke="#fff9e6" stroke-width="2.1"/>
  <circle cx="0" cy="-23" r="11.6" fill="#ece8d4"/>
  <path d="M-9-17q-1-16 9-16 10 0 9 16l-3 3H-6z" fill="#384348"/>
  <path d="M-6.8-24q3-1.5 5.5-5.4.8 3 7.2 5.2v2.3q-.2 6-5.9 6.3-6.3-.4-6.8-7z" fill="#f3ddc5"/>
  <path d="M-4.6-22.2h1.7" stroke="#40758f" stroke-width="1.65" stroke-linecap="round"/>
  <path d="M2.1-22.2h1.7" stroke="#ab8841" stroke-width="1.65" stroke-linecap="round"/>
  <path d="M-5-13.6q4.5-4.2 10 0" fill="#657e86"/>
</g>`;

/** Read-only, public map presentation. No command, model, save or engine ports are needed. */
export function createTownMap(world: MapWorld, view: () => Observation) {
  if (!world.formal) return campusDirectory(world, view);
  const node = pageSection("town");
  node.classList.add("town-map-page");
  node.setAttribute("aria-label", "小镇地图");
  node.dataset.noSwipe = "";
  const events = new AbortController(), options = { signal: events.signal };

  const toolbar = element("div", "town-map-toolbar"), searchBox = element("div", "town-map-search-box"), search = makeSearch();
  const searchIcon = element("span", "town-map-search-icon");
  searchIcon.innerHTML = glyph('<circle cx="10.5" cy="10.5" r="6.1"/><path d="m15.2 15.2 4.5 4.5"/>');
  const results = element("div", "town-map-results"), resultStatus = element("p", "town-map-result-status"), resultList = element("div");
  results.id = "town-map-results"; results.hidden = true;
  resultStatus.setAttribute("role", "status");
  results.append(resultStatus, resultList);
  search.setAttribute("aria-controls", results.id);
  searchBox.append(searchIcon, search, results);
  const regionBox = element("label", "town-map-region-box"), region = element("select", "town-map-region");
  regionBox.innerHTML = icon("town");
  region.id = "town-map-region";
  region.setAttribute("aria-label", "区域定位");
  const placeholder = new Option("区域", "");
  placeholder.disabled = true; placeholder.hidden = true;
  region.add(placeholder); region.add(new Option("全镇", "all"));
  for (const [id, label] of regions) region.add(new Option(label, id));
  region.value = ""; regionBox.append(region);
  const locate = mapButton("town-map-locate", "定位澪", glyph('<circle cx="12" cy="12" r="6.7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>'), "定位澪");
  toolbar.append(searchBox, regionBox, locate);

  const frame = element("div", "town-map-frame"), stage = element("div", "town-map-stage");
  const canvas = svgNode("svg", { id: "town-map-svg", role: "group", tabindex: "0", "aria-label": "小镇地图",
    "aria-describedby": "town-map-help", "data-no-swipe": "", viewBox: [TOWN_BOUNDS.x, TOWN_BOUNDS.y, TOWN_BOUNDS.width, TOWN_BOUNDS.height].join(" ") });
  const terrain = svgNode("g", { "aria-hidden": "true" }), buildings = svgNode("g", { "aria-hidden": "true" });
  const route = svgNode("g", { id: "town-map-route", "aria-hidden": "true" });
  const labels = svgNode("g", { class: "town-map-labels", "aria-label": "镇上地点" });
  const marker = svgNode("g", { id: "town-map-mio", role: "button", tabindex: "0", "aria-label": "澪的位置", "aria-controls": "town-map-detail" });
  marker.innerHTML = mioPin; marker.setAttribute("display", "none");
  canvas.append(terrain, route, buildings, labels, marker);
  const hint = element("p", "town-map-hint", "拖动地图 · 点选地点");
  hint.setAttribute("aria-hidden", "true");
  const help = element("span", "sr-only", "用方向键平移地图，加减键缩放，Home 键查看全镇。可用 Tab 键选择地点，按回车查看。");
  help.id = "town-map-help";
  const position = element("div", "town-map-position");
  position.id = "town-map-position";
  position.append(element("span", "town-map-live-dot"), element("strong", "", "澪"));
  const positionText = element("span", "town-map-position-text");
  position.append(positionText);
  const controls = element("div", "town-map-controls");
  controls.setAttribute("role", "group"); controls.setAttribute("aria-label", "地图视野");
  const zoomOut = mapButton("town-map-zoom-out", "缩小地图", glyph('<path d="M5 12h14"/>'));
  const zoomIn = mapButton("town-map-zoom-in", "放大地图", glyph('<path d="M5 12h14m-7-7v14"/>'));
  const fit = mapButton("town-map-fit", "重置地图，查看全镇", glyph('<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>'));
  controls.append(zoomOut, zoomIn, fit);
  stage.append(canvas, position, controls, hint, help);
  const detail = element("aside", "town-map-detail"), close = mapButton("town-map-detail-close", "关闭地点详情", icon("close"));
  detail.id = "town-map-detail"; detail.hidden = true; detail.setAttribute("aria-labelledby", "town-map-detail-title");
  const detailHeader = element("header"), detailTitle = element("h2"), detailArea = element("p", "town-map-detail-area");
  detailTitle.id = "town-map-detail-title"; detailTitle.tabIndex = -1;
  const detailWords = element("div"); detailWords.append(detailArea, detailTitle); detailHeader.append(detailWords, close);
  const detailBody = element("div", "town-map-detail-body");
  detail.append(detailHeader, detailBody);
  frame.append(stage, detail); node.append(toolbar, frame);

  let places = new Map<string, Place>(), selected: string | typeof liveSelection | null = null;
  let markerPoint: MapPoint | undefined, selectionTrigger: Element | null = null;
  let placesKey = "", labelsKey = "", detailKey = "", routeKey = "", resultKey = "", positionKey = "";
  let searching = false, firstFrame = true, artReady = false;
  const camera = createMapCamera(canvas, stage, () => markerPoint, (scale, min, max) => {
    zoomOut.disabled = scale <= min * 1.001; zoomIn.disabled = scale >= max * 0.999;
  }, () => { region.value = ""; });

  function syncLabels() {
    const next = JSON.stringify(Array.from(places.values(), p => [p.id, p.label]));
    if (next === labelsKey) return;
    labelsKey = next;
    const wanted = new Set<string>();
    for (const place of places.values()) {
      if (!Object.hasOwn(TOWN_SITES, place.id)) continue;
      wanted.add(place.id);
      const old = Array.from(labels.children).find(item => (item as SVGGElement).dataset.mapPlace === place.id);
      if (old?.getAttribute("aria-label") === place.label) continue;
      const label = siteLabel(place.id, place.label);
      if (old) old.replaceWith(label); else labels.append(label);
    }
    for (const label of Array.from(labels.children) as SVGGElement[]) if (!wanted.has(label.dataset.mapPlace!)) label.remove();
  }
  function readPlaces() {
    // lines is the public projection, including prices and walk times. Other homes omit private activities.
    const rows: readonly PublicPlace[] = world.town();
    const entries: Place[] = rows.flatMap(({ id, label, lines, area, hours, availability }) =>
      id ? [{ id, label, lines, ...(area ? { area } : {}), ...(hours ? { hours } : {}), ...(availability ? { availability } : {}) }] : []);
    const district = entries.find(p => p.id === "street")?.area;
    if (district && !entries.some(p => p.id === "residential")) entries.push({ id: "residential", label: district, area: district, lines: "" });
    const next = JSON.stringify(entries);
    if (next === placesKey) return;
    placesKey = next;
    places = new Map(entries.map(p => [p.id, p]));
    syncLabels();
  }
  function showResults(open: boolean) {
    searching = open; results.hidden = !open;
    if (!open) return;
    const query = search.value.trim().toLocaleLowerCase();
    const priority = (p: Place) => {
      const name = p.label.toLocaleLowerCase();
      if (!query || name === query) return 0;
      if (name.includes(query)) return 1;
      if ((p.area ?? "").toLocaleLowerCase().includes(query)) return 2;
      return p.lines.toLocaleLowerCase().includes(query) ? 3 : 4;
    };
    const matches = [...places.values()].map(p => ({ p, rank: priority(p) })).filter(m => m.rank < 4).sort((a, b) => a.rank - b.rank);
    const next = JSON.stringify([query, matches.map(({ p }) => [p.id, p.label, p.area])]);
    if (next === resultKey) return;
    resultKey = next;
    setText(resultStatus, !matches.length ? "没有找到，试试地点、商品或活动名。" : query ? `找到 ${matches.length} 个地点` : "地点一览");
    resultList.replaceChildren(...matches.map(({ p }) => {
      const result = element("button", "town-map-result");
      result.type = "button"; result.dataset.mapResult = p.id;
      result.append(element("span", "", p.label));
      if (p.area && p.area !== p.label) result.append(element("small", "", p.area));
      return result;
    }));
  }

  function markLabels(location: string | null) {
    const active = selected === liveSelection ? location : selected;
    for (const label of Array.from(labels.children) as SVGGElement[]) {
      const expanded = String(active === label.dataset.mapPlace);
      if (label.getAttribute("aria-expanded") !== expanded) label.setAttribute("aria-expanded", expanded);
      label.classList.toggle("is-here", location === label.dataset.mapPlace);
    }
  }
  function renderDetail(obs: Observation) {
    if (selected === null) return;
    const moment = obs.town, walking = moment?.journey;
    const id = selected === liveSelection ? moment?.location : selected, p = id ? places.get(id) : undefined;
    const members = id === "residential" ? [...places.values()].filter(other => other.area === p?.area && other.id !== id) : [];
    const here = !!id && moment?.location === id && !walking;
    const live = here ? [obs.people[0].activity, ...obs.people.slice(1).map(peer => peer.name)] : [];
    const onRoad = selected === liveSelection && walking;
    const next = JSON.stringify([selected === liveSelection, id, p, members.map(m => [m.id, m.label]), live, onRoad && [walking.labels, walking.leg], !!markerPoint]);
    if (next === detailKey) return;
    detailKey = next;
    if (!p && selected !== liveSelection) { closeDetail(false); return; }
    detail.hidden = false;
    setText(detailTitle, p?.label ?? (onRoad ? "路上的澪" : "澪的位置"));
    const area = p?.area && p.area !== p.label ? p.area : "";
    setText(detailArea, area); detailArea.hidden = !area;
    const body: HTMLElement[] = [];
    if (p) {
      const availability = p.availability === "open" ? "开放中" : p.availability === "closed" ? "未开放" : "";
      if (p.hours) {
        const hours = element("p", "town-map-hours");
        if (availability) hours.append(element("strong", p.availability === "closed" ? "is-closed" : "", availability));
        hours.append(element("span", "", p.hours)); body.push(hours);
      }
      for (const line of p.lines.split("。").filter(part => part && part !== p.hours && part !== "现在未开放")) body.push(element("p", "", line));
      if (!Object.hasOwn(TOWN_SITES, p.id)) body.push(element("p", "town-map-note", "这个地点还没有标在地图上。"));
    }
    if (onRoad) {
      body.push(element("p", "", `正在从${walking.labels[walking.leg]}走向${walking.labels[walking.leg + 1]}。`));
      if (walking.leg + 1 < walking.labels.length - 1) body.push(element("p", "", "这次步行的终点是" + walking.labels.at(-1) + "。"));
      if (!markerPoint) body.push(element("p", "town-map-note", "这段路还没有标在地图上。"));
    } else if (selected === liveSelection && !p) body.push(element("p", "", obs.place));
    if (here) {
      const now = element("div", "town-map-here");
      now.append(element("strong", "", "澪在这里"), element("p", "", live[0]));
      if (live.length > 1) now.append(element("p", "", "同场 · " + live.slice(1).join("、")));
      body.push(now);
    }
    if (members.length) {
      const list = element("div", "town-map-members");
      for (const member of members) {
        const button = element("button", "", member.label);
        button.type = "button"; button.dataset.mapMember = member.id; list.append(button);
      }
      body.push(list);
    }
    detailBody.replaceChildren(...body);
  }

  function refreshMoment(obs: Observation) {
    const moment = obs.town, walking = moment?.journey, location = walking ? null : moment?.location ?? null;
    const from = walking?.nodes[walking.leg], to = walking?.nodes[walking.leg + 1];
    markerPoint = walking && from && to ? pointOnTownRoad(from, to, walking.legProgress) :
      location && Object.hasOwn(TOWN_SITES, location) && places.has(location) ? TOWN_SITES[location]!.point : undefined;
    const nextRoute = JSON.stringify(walking ? [walking.nodes, walking.leg] : null);
    if (routeKey !== nextRoute) {
      routeKey = nextRoute;
      const paths: SVGPathElement[] = [];
      if (walking) for (let i = 0; i < walking.nodes.length - 1; ++i) {
        const a = walking.nodes[i]!, b = walking.nodes[i + 1]!, road = townRoad(a, b);
        if (road) paths.push(svgNode("path", { d: road.path, "data-from": a, "data-to": b,
          class: i === walking.leg ? "is-current" : i < walking.leg ? "is-past" : "is-ahead" }));
      }
      route.replaceChildren(...paths);
    }
    const summary = walking ? walking.labels[walking.leg] + " → " + walking.labels[walking.leg + 1] : obs.place;
    setText(positionText, summary);
    const nextPosition = JSON.stringify([markerPoint, location, summary]);
    if (nextPosition !== positionKey) {
      positionKey = nextPosition;
      position.title = walking ? "澪正在步行 · " + summary : "澪的位置 · " + summary;
      marker.dataset.location = location ?? "";
      marker.setAttribute("aria-label", "澪的位置 · " + summary);
      if (markerPoint) {
        marker.removeAttribute("display");
        marker.setAttribute("transform", `translate(${markerPoint.x} ${markerPoint.y})`);
      } else {
        marker.setAttribute("display", "none");
        marker.removeAttribute("transform");
      }
    }
    markLabels(location);
  }

  function pointForSelection() {
    if (selected === liveSelection) return markerPoint;
    return selected && Object.hasOwn(TOWN_SITES, selected) ? TOWN_SITES[selected]!.point : undefined;
  }
  function reveal(point: MapPoint, force: boolean) {
    const box = stage.getBoundingClientRect(), paper = detail.getBoundingClientRect();
    const overlay = !detail.hidden && paper.top < box.bottom - 4;
    const offset = overlay ? (detail.classList.contains("at-left") ? box.left - paper.right : box.right - paper.left) / 2 : 0;
    const p = camera.screenPoint(point);
    const covered = overlay && p.x > paper.left - box.left - 18 && p.x < paper.right - box.left + 18 && p.y < paper.bottom - box.top + 26;
    if (force || covered || p.x < 27 || p.x > box.width - 27 || p.y < 32 || p.y > box.height - 38) {
      region.value = ""; camera.locate(point, true, offset);
    }
  }
  function choose(id: string | typeof liveSelection, trigger: Element | null, center: boolean, focus: boolean) {
    if (id !== liveSelection && !places.has(id)) return;
    const changed = selected !== id;
    selected = id; selectionTrigger = trigger; detailKey = "";
    showResults(false);
    const obs = view(); renderDetail(obs); markLabels(obs.town?.location ?? null);
    if (changed) detail.scrollTop = 0;
    camera.resize();
    const point = pointForSelection();
    // Keep the selected landmark visible even at the far edge of the drawing.
    detail.classList.toggle("at-left", !!point && camera.screenPoint(point).x > stage.clientWidth * 0.6);
    if (point) reveal(point, center);
    if (focus) detailTitle.focus({ preventScroll: true });
  }
  function closeDetail(restoreFocus: boolean) {
    selected = null; detail.hidden = true; detailKey = "";
    markLabels(view().town?.location ?? null);
    if (restoreFocus) {
      const target = selectionTrigger;
      if (target instanceof SVGElement && canvas.contains(target)) target.focus({ preventScroll: true });
      else if (target instanceof HTMLElement && target.isConnected && !target.closest("[hidden]")) target.focus({ preventScroll: true });
      else canvas.focus({ preventScroll: true });
      showResults(false);
    }
    selectionTrigger = null;
  }
  function fullMap() {
    closeDetail(false); showResults(false); region.value = "all"; camera.frame(TOWN_BOUNDS);
  }
  function locateMio(trigger: Element, open: boolean) {
    const point = markerPoint;
    if (open || !point) choose(liveSelection, trigger, true, true);
    else {
      closeDetail(false); showResults(false); region.value = "";
      camera.locate(point, true);
    }
  }
  function activateSite(target: Element, keyboard: boolean) {
    if (target.closest("#town-map-mio")) { locateMio(marker, true); return; }
    const site = target.closest<SVGElement>("[data-map-place],[data-map-building]");
    const id = site?.dataset.mapPlace ?? site?.dataset.mapBuilding;
    if (id) choose(id, site?.dataset.mapPlace ? site : labels.querySelector(`[data-map-place="${CSS.escape(id)}"]`), false, keyboard);
    else showResults(false);
  }
  canvas.addEventListener("click", e => {
    if (e.target instanceof Element && (!camera.dragged || e.detail === 0)) activateSite(e.target, e.detail === 0);
  }, options);
  canvas.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof Element)) return;
    const step = e.shiftKey ? 140 : 54;
    switch (e.key) {
      case "ArrowLeft": camera.pan(step, 0); break;
      case "ArrowRight": camera.pan(-step, 0); break;
      case "ArrowUp": camera.pan(0, step); break;
      case "ArrowDown": camera.pan(0, -step); break;
      case "+": case "=": camera.zoomAt(1.35); break;
      case "-": case "_": camera.zoomAt(1 / 1.35); break;
      case "Home": fullMap(); break;
      case "Enter": case " ": activateSite(e.target, true); break;
      default: return;
    }
    e.preventDefault();
  }, options);
  canvas.addEventListener("focusin", e => {
    if (!(e.target instanceof SVGElement) || !e.target.matches(":focus-visible")) return;
    const id = e.target.dataset.mapPlace;
    const point = id ? TOWN_SITES[id]?.label : e.target === marker ? markerPoint : undefined;
    if (point) reveal(point, false);
  }, options);
  search.addEventListener("focus", () => showResults(true), options);
  search.addEventListener("input", () => showResults(true), options);
  search.addEventListener("keydown", e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "Enter") {
      showResults(true);
      const first = resultList.querySelector<HTMLButtonElement>("button");
      if (first) {
        e.preventDefault();
        if (e.key === "Enter") choose(first.dataset.mapResult!, search, true, true);
        else first.focus();
      }
    }
  }, options);
  resultList.addEventListener("click", e => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-map-result]") : null;
    if (button) choose(button.dataset.mapResult!, search, true, true);
  }, options);
  searchBox.addEventListener("focusout", e => {
    if (e.relatedTarget instanceof Node && !searchBox.contains(e.relatedTarget)) showResults(false);
  }, options);
  resultList.addEventListener("keydown", e => {
    if (!(e.target instanceof HTMLButtonElement)) return;
    const target = e.key === "ArrowDown" ? e.target.nextElementSibling : e.key === "ArrowUp" ? e.target.previousElementSibling ?? search : null;
    if (target instanceof HTMLElement) { e.preventDefault(); target.focus(); }
  }, options);
  node.addEventListener("pointerdown", e => {
    if (e.target instanceof Element && !searchBox.contains(e.target)) showResults(false);
  }, options);
  node.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (searching) { search.focus({ preventScroll: true }); showResults(false); }
    else if (!detail.hidden) closeDetail(true);
    else return;
    e.preventDefault(); e.stopPropagation();
  }, options);
  region.addEventListener("change", () => {
    if (region.value === "all") { fullMap(); return; }
    const bounds = TOWN_REGIONS[region.value];
    if (bounds) { closeDetail(false); showResults(false); camera.frame(bounds); }
  }, options);
  locate.addEventListener("click", () => locateMio(locate, false), options);
  zoomOut.addEventListener("click", () => camera.zoomAt(1 / 1.35), options);
  zoomIn.addEventListener("click", () => camera.zoomAt(1.35), options);
  fit.addEventListener("click", fullMap, options);
  close.addEventListener("click", () => closeDetail(true), options);
  detailBody.addEventListener("click", e => {
    const item = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-map-member]") : null;
    if (item) choose(item.dataset.mapMember!, canvas, true, true);
  }, options);

  return { node,
    refresh() {
      // Parse the fixed drawing once, on opening the town. Public names are always inserted as text.
      if (!artReady) {
        terrain.innerHTML = TOWN_TERRAIN_SVG + TOWN_ROADS_SVG;
        buildings.innerHTML = TOWN_BUILDINGS_SVG;
        artReady = true;
      }
      const obs = view();
      readPlaces(); refreshMoment(obs); renderDetail(obs);
      if (searching) showResults(true);
      camera.resize();
      if (firstFrame) { camera.frame("initial"); firstFrame = false; }
    },
    reset() {
      search.value = ""; showResults(false); closeDetail(false);
      placesKey = labelsKey = routeKey = resultKey = positionKey = "";
      markerPoint = undefined; region.value = ""; firstFrame = true;
    },
    destroy() { events.abort(); camera.destroy(); },
  };
}
