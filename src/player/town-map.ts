import { mountAtlas } from "./paper-map.ts";
import { onChart } from "./atlas-position.ts";
import { atlasLayer, postcard } from "./folio-elements.ts";
import { passage } from "../observation/town.ts";
import type { Observation } from "../observation/types.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { icon } from "./icons.ts";
import { element, pageSection, setText } from "./reading-elements.ts";
import { TOWN_BUILDINGS_SVG } from "./town-map-art.ts";
import { pointOnTownRoad, TOWN_BOUNDS, TOWN_ROADS, TOWN_REGIONS, TOWN_SITES, townInk } from "./town-map-layout.ts";
import type { MapBox, MapPoint } from "./town-map-layout.ts";

type MapWorld = Pick<PlayerRuntime, "formal" | "town" | "walks">;
type PublicPlace = Readonly<{
  id?: string; label: string; lines: string; status?:string; hours?:readonly number[]|undefined;
}>;
type Place = PublicPlace & { id: string };
const regions = [["residential", "居住区"], ["school", "校园"], ["commerce", "商业街"], ["leisure", "休闲区"]] as const;
const liveSelection = Symbol("澪的位置");
const svgNS = "http://www.w3.org/2000/svg";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function duration(seconds:number) {
  const m=Math.floor(seconds/60),s=seconds%60;
  return m ? m+" 分"+(s?" "+s+" 秒":"钟") : s+" 秒";
}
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
    const places = world.town().filter(p => p.label.toLocaleLowerCase().includes(query));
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
  onCamera: (scale: number, minimum: number, maximum: number, printScale: number) => void, onManual: () => void) {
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
    // Keep names independent of zoom, but not of the size of the page.
    // The full atlas keeps its 1280 layout at larger desktop resolutions.
    const printScale=clamp(Math.min(width/830,height/455),1,1.55);
    canvas.classList.toggle("is-overview", scale < 0.43);
    onCamera(scale, minimum(), maximum(),printScale);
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

// Anchor the tip to the public map position; keep the name readable at every zoom.
const mioPin = `<g class="town-map-pin-art">
  <ellipse cx="0" cy=".5" rx="7" ry="2.4" fill="#502b2b" opacity=".24"/>
  <path d="M0 0C-4-6-17-15-17-26a17 17 0 1 1 34 0C17-15 4-6 0 0Z" fill="#302638" stroke="#fff8e7" stroke-width="2"/>
  <circle cx="0" cy="-26" r="13" fill="#ff8876"/>
  <text text-anchor="middle" y="-20.5" font-size="16.5" font-weight="800" fill="#292130">澪</text>
</g>`;

/** Read-only, public map presentation. No command, model, save or engine ports are needed. */
export function createTownMap(world: PlayerRuntime, view: () => Observation, close: () => void,wind=false) {
  if (!world.formal) return campusDirectory(world, view);
  const node=pageSection("town");
  node.setAttribute("aria-label","小镇地图");
  node.dataset.noSwipe="";
  let old:ReturnType<typeof printedDirectory>|undefined;
  let atlas:ReturnType<typeof mountAtlas>|undefined;
  let release:(()=>void)|undefined;
  function leave(){
    release?.();release=undefined;
    if(!atlas)return;
    atlas.dispose();atlas=undefined;
    node.replaceChildren();node.classList.remove("street-chart");
  }
  function reset(){
    leave();old?.destroy();old=undefined;
    node.replaceChildren();node.classList.remove("town-map-page");
  }
  function refresh(){
    if(atlas&&release)return;
    const moment=view().town;
    // Older formal saves keep their own simulation clock and leg durations.
    // In 3D their walk shots already use these streets; project that same leg here.
    if(!moment||!wind&&!moment.surveyed){
      old??=printedDirectory(world,view,node);
      old.refresh();return;
    }
    const hold=world.holdMap();
    if(atlas&&!hold)return;
    if(old||atlas)reset();
    release=hold;
    node.classList.add("street-chart");
    const holder=element("div","chart-holder");node.append(holder);
    const directory:readonly PublicPlace[]=world.town();
    atlas=mountAtlas(holder,{...onChart(view().town!),close,status:id=>directory.find(p=>p.id===id)?.status});
  }
  return {node,refresh,reset,leave,destroy:reset,back:()=>atlas?.back()??false,
    locateScene(scene:Observation){
      if(old)old.locateScene(scene);
      else if(scene.town)atlas?.locate(onChart(scene.town,scene.station));
    }};
}

// Pre-survey saves and campus demos keep their original place and access lists.
function printedDirectory(world:MapWorld,view:()=>Observation,node:HTMLElement){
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
  const locate = mapButton("town-map-locate", "澪的位置", glyph('<circle cx="12" cy="12" r="6.7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>'), "定位澪");
  const districts=element("nav","districts");
  districts.setAttribute("aria-label","地图区域");
  for(const option of Array.from(region.options).filter(o=>o.value)){
    const b=element("button","",option.text);b.type="button";b.dataset.district=option.value;
    b.onclick=()=>{region.value=option.value;region.dispatchEvent(new Event("change"));};
    districts.append(b);
  }
  const syncDistrict=()=>{
    for(const b of districts.querySelectorAll("button"))b.setAttribute("aria-pressed",String((region.value||"all")===b.dataset.district));
  };
  syncDistrict();
  toolbar.append(districts,regionBox,searchBox);

  const frame = element("div", "town-map-frame"), stage = element("div", "town-map-stage");
  const canvas = svgNode("svg", { id: "town-map-svg", role: "group", tabindex: "0", "aria-label": "小镇地图",
    "aria-describedby": "town-map-help", "data-no-swipe": "", viewBox: [TOWN_BOUNDS.x, TOWN_BOUNDS.y, TOWN_BOUNDS.width, TOWN_BOUNDS.height].join(" ") });
  const terrain = atlasLayer("terrain"), buildings = svgNode("g", { "aria-hidden": "true" });
  const route = svgNode("g", { id: "town-map-route", "aria-hidden": "true" });
  const labels = svgNode("g", { class: "town-map-labels", "aria-label": "镇上地点" });
  const marker = svgNode("g", { id: "town-map-mio", role: "button", tabindex: "0", "aria-label": "澪的位置", "aria-controls": "town-map-detail" });
  marker.innerHTML = mioPin; marker.setAttribute("display", "none");
  canvas.append(terrain, buildings, route, labels, marker);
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
  stage.append(canvas, position, controls, help);
  const detail = element("aside", "town-map-detail"), close = mapButton("town-map-detail-close", "关闭地点详情", icon("close"));
  detail.id = "town-map-detail"; detail.hidden = true; detail.setAttribute("aria-labelledby", "town-map-detail-title");
  const detailHeader = element("header"), detailTitle = element("h2");
  detailTitle.id = "town-map-detail-title"; detailTitle.tabIndex = -1;
  detailHeader.append(detailTitle, close);
  const detailBody = element("div", "town-map-detail-body");
  detail.append(detailHeader, detailBody);
  const rail=element("aside","map-rail"),card=element("figure","site-print"),post=postcard();
  const live=element("canvas");live.id="map-photo";live.width=480;live.height=270;live.hidden=true;
  const current=element("div","map-current"),routes=element("section","map-links");
  const approach=svgNode("g",{class:"town-map-adjacent","aria-hidden":"true","pointer-events":"none"});
  route.before(approach);
  card.append(live);rail.append(card,current,detail,routes,locate);
  frame.append(stage);node.append(toolbar,frame,rail);

  let places = new Map<string, Place>(), selected: string | typeof liveSelection | null = null;
  let markerPoint: MapPoint | undefined, selectionTrigger: Element | null = null;
  let placesKey = "", labelsKey = "", detailKey = "", routeKey = "", resultKey = "", positionKey = "";
  let searching = false, firstFrame = true, artReady = false;
  const camera = createMapCamera(canvas, stage, () => markerPoint, (scale, min, max, printScale) => {
    // Scaling the labels must not invalidate style on every path in the town.
    labels.style.setProperty("--town-label-scale",String(clamp(0.8*printScale/scale,0.42,3.4)));
    marker.style.setProperty("--town-marker-scale",String(printScale/scale));
    zoomOut.disabled = scale <= min * 1.001; zoomIn.disabled = scale >= max * 0.999;
  }, () => { region.value = ""; syncDistrict(); });

  function syncLabels() {
    const next = JSON.stringify(Array.from(places.values(), p => [p.id, p.label]));
    if (next === labelsKey) return;
    labelsKey = next;
    // Only the surveyed town has a route and public address for the baker.
    const baker=buildings.querySelector<SVGGElement>('[data-map-building="bakery"]');
    if(baker)baker.style.display=places.has("bakery")?"":"none";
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
    const rows: readonly PublicPlace[] = world.town();
    const entries: Place[] = rows.flatMap(row => row.id ? [{...row, id:row.id}] : []);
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
    // Index only the place name. Uses, access, residents and merchandise are not search keys.
    const matches = [...places.values()].filter(p => p.label.toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(b.label.toLocaleLowerCase() === query) - Number(a.label.toLocaleLowerCase() === query));
    const next = JSON.stringify([query, matches.map(p => [p.id, p.label])]);
    if (next === resultKey) return;
    resultKey = next;
    setText(resultStatus, !matches.length ? "没有找到这个地点。" : query ? `找到 ${matches.length} 个地点` : "地点一览");
    resultList.replaceChildren(...matches.map(p => {
      const result = element("button", "town-map-result");
      result.type = "button"; result.dataset.mapResult = p.id;
      result.append(element("span", "", p.label));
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
  let placeKey="";
  const estimates=new Map<string,HTMLElement>();
  function refreshEstimates(ways:ReturnType<MapWorld["walks"]>) {
    for(const way of ways??[]){
      const label=estimates.get(way.to);
      if(!label)continue;
      const pause=way.waiting?"含等电车 "+duration(way.waiting):"";
      const estimate="约 "+duration(way.seconds);
      const title=way.metres+" 米"+(pause?"，"+pause:"");
      if(label.title!==title)label.title=title;
      setText(label,estimate);
    }
  }
  function showCard(obs:Observation){
    syncDistrict();
    const here=obs.town?.location;
    const id=selected===null||selected===liveSelection?here:selected;
    const place=id?places.get(id):undefined;
    const journey=obs.town?.journey;
    const surveyed=obs.town?.surveyed;
    const ways=surveyed&&id?world.walks(id):undefined;
    const key=JSON.stringify([id,here,place,selected===null,surveyed,journey?.nodes,journey?.leg,journey?.legMs,obs.place]);
    if(key===placeKey){refreshEstimates(ways);return;}
    estimates.clear();placeKey=key;
    current.hidden=selected!==null;
    if(selected===null&&!firstFrame)rail.scrollTop=0;
    current.replaceChildren(element("h2","",obs.place));
    live.hidden=true;delete live.dataset.request;
    card.replaceChildren(post(id??undefined),live);
    if(id&&id===here&&!obs.town?.journey)live.dataset.request=id;
    const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
    routes.replaceChildren();approach.replaceChildren();
    if(place?.status){
      const hours=place.hours?.map(clock).join(" – ");
      const stated=selected!==null&&place.lines.includes(place.status);
      if(hours||!stated){
        const access=element("p","map-access",stated?"开放时间":place.status);
        if(hours)access.append(element("time","",hours));
        routes.append(access);
      }
    }
    if(surveyed&&journey?.metres!==undefined&&!id){
      const i=journey.leg;
      const leg=journey.labels[i]+" → "+journey.labels[i+1];
      const interval=duration(Math.round(journey.legMs/1000));
      const where=element("h3","",leg);
      const time=element("p","map-access",journey.metres+" 米");
      time.append(element("time","","约 "+interval));
      routes.append(where,time);
      if(journey.wait)routes.append(element("p","","含道口等候 "+duration(Math.round(journey.wait.ms/1000))));
    }
    if(!id)return;
    const neighbours=TOWN_ROADS.filter(r=>r.from===id||r.to===id)
      .map(r=>({to:r.from===id?r.to:r.from,note:r.minutes+" 分钟"}));
    // Include every on-campus destination, and the main connecting streets
    // even when they're not among the nearest five doors.
    const roads=ways?.filter((w,i)=>i<5||neighbours.some(r=>r.to===w.to)||w.to==="school"||id==="school"&&w.to==="rooftop")
      .map(w=>({to:w.to,note:""}))??neighbours;
    if(roads.length)routes.append(element("h3","",ways?"现在出发 · 步行到门口":"步行路线"));
    for(const {to,note} of roads){
      const destination=places.get(to);
      if(!destination)continue;
      const link=element("button","",destination.label);link.type="button";
      const estimate=element("span","",note);
      if(ways)estimates.set(to,estimate);
      link.append(estimate);
      link.onclick=()=>choose(to,locate,true,true);
      routes.append(link);
      const path=townInk(id,to,surveyed);
      if(!journey&&roads.length<=3&&path)
        approach.append(svgNode("path",{d:path,fill:"none",stroke:"#bc4644","stroke-width":"3","stroke-dasharray":"8 6"}));
    }
    refreshEstimates(ways);
  }
  function renderDetail(obs: Observation) {
    showCard(obs);
    if (selected === null) return;
    const moment = obs.town, walking = moment?.journey;
    const id = selected === liveSelection ? moment?.location : selected, p = id ? places.get(id) : undefined;
    const onRoad = selected === liveSelection && walking;
    const next = JSON.stringify([selected === liveSelection, id, p, onRoad && walking.labels.at(-1), !!markerPoint, !p && obs.place]);
    if (next === detailKey) return;
    detailKey = next;
    if (!p && selected !== liveSelection) { closeDetail(false); return; }
    detail.hidden = false;
    setText(detailTitle, onRoad ? (passage(walking).waiting?"在道口等电车":"在途中") : p?.label ?? "澪的位置");
    const body: HTMLElement[] = [];
    if (onRoad) {
      body.push(element("p", "", "目的地：" + walking.labels.at(-1)));
      if (!markerPoint) body.push(element("p", "town-map-note", "这段路还没有标在地图上。"));
    } else if (p) {
      if (p.lines) body.push(element("p", "", p.lines));
      if (!Object.hasOwn(TOWN_SITES, p.id)) body.push(element("p", "town-map-note", "这个地点还没有标在地图上。"));
    } else body.push(element("p", "", obs.place));
    detailBody.replaceChildren(...body);
  }

  function refreshMoment(obs: Observation) {
    const moment = obs.town, walking = moment?.journey, location = walking ? null : moment?.location ?? null;
    const from = walking?.nodes[walking.leg], to = walking?.nodes[walking.leg + 1];
    markerPoint = walking && from && to ? pointOnTownRoad(from, to, passage(walking).progress, moment.surveyed) :
      location && Object.hasOwn(TOWN_SITES, location) && places.has(location) ? TOWN_SITES[location]!.point : undefined;
    const nextRoute = JSON.stringify(walking ? [walking.nodes, walking.leg,moment.surveyed] : null);
    if (routeKey !== nextRoute) {
      routeKey = nextRoute;
      const paths: SVGPathElement[] = [];
      if (walking) for (let i = 0; i < walking.nodes.length - 1; ++i) {
        const a = walking.nodes[i]!, b = walking.nodes[i + 1]!, path = townInk(a,b,moment.surveyed);
        if (path) paths.push(svgNode("path", { d: path, "data-from": a, "data-to": b,
          class: i === walking.leg ? "is-current" : i < walking.leg ? "is-past" : "is-ahead" }));
      }
      route.replaceChildren(...paths);
    }
    const waiting=walking&&passage(walking).waiting;
    const summary = waiting?"道口等车 → "+walking.labels.at(-1):
      walking ? walking.labels[walking.leg] + " → " + walking.labels[walking.leg + 1] : obs.place;
    setText(positionText, summary);
    const nextPosition = JSON.stringify([markerPoint, location, summary]);
    if (nextPosition !== positionKey) {
      positionKey = nextPosition;
      position.title = walking ? (waiting?"澪在道口 · ":"澪正在步行 · ") + summary : "澪的位置 · " + summary;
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
    const overlay = !detail.hidden && paper.left < box.right && paper.top < box.bottom - 4;
    const offset = overlay ? (detail.classList.contains("at-left") ? box.left - paper.right : box.right - paper.left) / 2 : 0;
    const p = camera.screenPoint(point);
    const covered = overlay && p.x > paper.left - box.left - 18 && p.x < paper.right - box.left + 18 && p.y < paper.bottom - box.top + 26;
    if (force || covered || p.x < 27 || p.x > box.width - 27 || p.y < 32 || p.y > box.height - 38) {
      region.value = ""; syncDistrict(); camera.locate(point, true, offset);
    }
  }
  function choose(id: string | typeof liveSelection, trigger: Element | null, center: boolean, focus: boolean) {
    if (id !== liveSelection && !places.has(id)) return;
    const changed = selected !== id;
    selected = id; selectionTrigger = trigger; detailKey = "";
    showResults(false);
    const obs = view(); renderDetail(obs); markLabels(obs.town?.location ?? null);
    if (changed) rail.scrollTop = 0;
    camera.resize();
    const point = pointForSelection();
    // Keep the selected landmark visible even at the far edge of the drawing.
    detail.classList.toggle("at-left", !!point && camera.screenPoint(point).x > stage.clientWidth * 0.6);
    if (point) reveal(point, center);
    if (focus) detailTitle.focus({ preventScroll: true });
  }
  function closeDetail(restoreFocus: boolean) {
    selected = null; detail.hidden = true; detailKey = "";
    markLabels(view().town?.location ?? null);showCard(view());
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
    closeDetail(false); showResults(false); region.value = "all"; syncDistrict(); camera.frame(TOWN_BOUNDS);
  }
  function locateMio(trigger: Element, open: boolean) {
    const point = markerPoint;
    if (open || !point) choose(liveSelection, trigger, true, true);
    else {
      closeDetail(false); showResults(false); region.value = ""; syncDistrict();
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
    syncDistrict();
    if (region.value === "all") { fullMap(); return; }
    const bounds = TOWN_REGIONS[region.value];
    if (bounds) { closeDetail(false); showResults(false); camera.frame(bounds); }
  }, options);
  locate.addEventListener("click", () => locateMio(locate, false), options);
  zoomOut.addEventListener("click", () => camera.zoomAt(1 / 1.35), options);
  zoomIn.addEventListener("click", () => camera.zoomAt(1.35), options);
  fit.addEventListener("click", fullMap, options);
  close.addEventListener("click", () => closeDetail(true), options);

  return { node,
    // Only the explicit scene shortcut recenters. Switching bookmarks keeps
    // the camera, search and selection. Do not retarget the observer or Mio.
    locateScene(scene:Observation){
      const town=scene.town;
      rail.scrollTop=0;
      if(!town||(!scene.station&&town.id===view().town?.id)){
        locateMio(locate,false);
        return;
      }
      const trip=town.journey;
      const site=scene.station??(trip?trip.nodes[trip.leg+1]:town.location);
      if(site&&places.has(site))choose(site,locate,true,false);
      else fullMap();
      if(trip){
        const point=pointOnTownRoad(trip.nodes[trip.leg]!,trip.nodes[trip.leg+1]!,passage(trip).progress,town.surveyed);
        if(point)camera.locate(point,true);
      }
    },
    refresh() {
      // The overlay stays above the roof illustration but lets clicks
      // pass through to the original building hit areas.
      if (!artReady) {
        buildings.innerHTML = TOWN_BUILDINGS_SVG;
        artReady = true;
      }
      const obs = view();
      readPlaces(); refreshMoment(obs); renderDetail(obs);
      if (searching) showResults(true);
      // ResizeObserver measures the completed stage before it is painted.
      // An explicit locate/pan can still ask for its dimensions immediately.
      if (firstFrame) { camera.frame("initial"); firstFrame = false; }
    },
    reset() {
      search.value = ""; showResults(false); closeDetail(false);
      placesKey = labelsKey = routeKey = resultKey = positionKey = "";
      estimates.clear();placeKey="";live.hidden=true;delete live.dataset.request;card.replaceChildren(live);
      markerPoint = undefined; region.value = ""; syncDistrict(); firstFrame = true;
    },
    destroy() { events.abort(); camera.destroy(); },
  };
}
