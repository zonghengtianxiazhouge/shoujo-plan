import { assetKey, parseResourceReference, parseSceneActor } from "./catalog.ts";
import type {
  ActorAppearance, ActorPose, CatalogAsset, ContentDigest, ResolvedActor, ResolvedCommand, ResolvedScene, SceneCatalog,
  SceneContentSnapshot, SceneDraft, SceneIdentity, SceneResourceReference, SceneSource, StableSceneCursor,
} from "./types.ts";
import { boolean, choice, distinct, fail, freeze, id, integer, object, records, sha, text, version } from "./validation.ts";

export { SceneValidationError } from "./validation.ts";

const versionKeys = ["timelineId", "sceneInstanceId", "sceneId", "scriptVersion", "assetsRevision"] as const;
const contentKeys = ["contentSnapshot", "title", "actors", "commands"] as const;
const draftKeys = [...versionKeys, "mode", "sourceFactIds", "resolvedBranchId", "resources", ...contentKeys] as const;
const sourceModes = ["live", "replay", "preview"] as const;
const maxCommands = 1000;

function identity(row: Record<string, unknown>, path: string): Omit<SceneIdentity, "scriptHash"> {
  return {
    timelineId: id(row.timelineId, `${path}.timelineId`),
    sceneInstanceId: id(row.sceneInstanceId, `${path}.sceneInstanceId`),
    sceneId: id(row.sceneId, `${path}.sceneId`),
    scriptVersion: id(row.scriptVersion, `${path}.scriptVersion`),
    assetsRevision: id(row.assetsRevision, `${path}.assetsRevision`),
  };
}
function parseSource(row: Record<string, unknown>, timelineId: string, path: string): SceneSource {
  const mode = choice(row.mode, `${path}.mode`, sourceModes);
  const namespace = timelineId.startsWith("preview:");
  if (namespace !== (mode === "preview")) fail(`${path}.timelineId`, "预览时间线须使用 preview: 前缀，正式时间线不能使用该前缀");
  const ids = records(row.sourceFactIds, `${path}.sourceFactIds`, mode === "preview" ? 0 : 1, mode === "preview" ? 0 : 256, id);
  distinct(ids, i => i, `${path}.sourceFactIds`);
  return mode === "preview" ? {mode, sourceFactIds: []} : {mode, sourceFactIds: ids as [string, ...string[]]};
}

type ResolveAsset = (value: unknown, path: string, purpose: SceneResourceReference["purpose"]) => string;
type ResolveActor = (value: unknown, path: string) => ActorAppearance;

function semantics(row: Record<string, unknown>, path: string, actor: ActorAppearance) {
  const expression = id(row.expression, `${path}.expression`);
  if (!actor.expressions.includes(expression)) fail(`${path}.expression`, "演员未登记此语义表情");
  if (row.motion === undefined) return {expression};
  const motion = id(row.motion, `${path}.motion`);
  if (!actor.motions.includes(motion)) fail(`${path}.motion`, "演员未登记此语义动作");
  return {expression, motion};
}
function pose(raw: unknown, path: string, actor: ResolveActor): ActorPose {
  const row = object(raw, path, ["actorId", "slot", "visible", "expression", "motion", "facing", "emphasis"]);
  const a = actor(row.actorId, `${path}.actorId`);
  return {actorId: a.actorId,
    slot: choice(row.slot, `${path}.slot`, ["left", "center", "right"]),
    visible: boolean(row.visible, `${path}.visible`), ...semantics(row, path, a),
    facing: choice(row.facing, `${path}.facing`, ["left", "front", "right"]),
    emphasis: choice(row.emphasis, `${path}.emphasis`, ["speaking", "listening", "none"])};
}
function command(raw: unknown, indexPath: string, actor: ResolveActor, asset: ResolveAsset): ResolvedCommand {
  const base = object(raw, indexPath);
  const name = id(base.id, `${indexPath}.id`), path = `${indexPath}(${name})`;
  const kind = choice(base.kind, `${path}.kind`, ["stage", "line", "expression", "audio", "cg", "wait"]);
  const fields = (keys: readonly string[]) => object(raw, path, ["id", "kind", ...keys]);
  if (kind === "stage") {
    const row = fields(["backgroundKey", "actors", "framing"]);
    const actors = records(row.actors, `${path}.actors`, 0, 3, (v, p) => pose(v, p, actor));
    distinct(actors, a => a.actorId, `${path}.actors`);
    distinct(actors.filter(a => a.visible), a => a.slot, `${path}.visibleSlots`);
    return {id: name, kind, actors, backgroundKey: asset(row.backgroundKey, `${path}.backgroundKey`, "background"),
      framing: choice(row.framing, `${path}.framing`, ["wide", "medium", "close-left", "close-right"])};
  }
  if (kind === "line") {
    const row = fields(["style", "actorId", "text", "voiceKey"]);
    const style = choice(row.style, `${path}.style`, ["dialogue", "narration", "inner-voice"]);
    if (style === "narration" && row.actorId !== undefined) fail(`${path}.actorId`, "旁白不能绑定说话演员");
    const actorId = style === "narration" ? {} : {actorId: actor(row.actorId, `${path}.actorId`).actorId};
    return {id: name, kind, style, ...actorId, text: text(row.text, `${path}.text`, 4000),
      ...(row.voiceKey === undefined ? {} : {voiceKey: asset(row.voiceKey, `${path}.voiceKey`, "voice")})};
  }
  if (kind === "expression") {
    const row = fields(["actorId", "expression", "motion"]);
    const a = actor(row.actorId, `${path}.actorId`);
    return {id: name, kind, actorId: a.actorId, ...semantics(row, path, a)};
  }
  if (kind === "audio") {
    const row = fields(["channel", "action", "assetKey", "fadeMs"]);
    const channel = choice(row.channel, `${path}.channel`, ["bgm", "ambience", "sfx"]);
    const action = choice(row.action, `${path}.action`, ["play", "stop"]);
    if (action === "stop" && row.assetKey !== undefined) fail(`${path}.assetKey`, "停止通道不接受另一个资源");
    return {id: name, kind, action, channel, fadeMs: integer(row.fadeMs, `${path}.fadeMs`, 0, 5000),
      ...(action === "stop" ? {} : {assetKey: asset(row.assetKey, `${path}.assetKey`, channel)})};
  }
  if (kind === "cg") {
    const row = fields(["action", "assetKey", "transition", "durationMs"]);
    const action = choice(row.action, `${path}.action`, ["show", "hide"]);
    const transition = choice(row.transition, `${path}.transition`, ["cut", "fade", "crossfade"]);
    if (action === "hide" && row.assetKey !== undefined) fail(`${path}.assetKey`, "隐藏 CG 不接受新图");
    const durationMs = integer(row.durationMs, `${path}.durationMs`, 0, transition === "cut" ? 0 : 5000);
    return {id: name, kind, action, transition, durationMs,
      ...(action === "hide" ? {} : {assetKey: asset(row.assetKey, `${path}.assetKey`, "cg")})};
  }
  const row = fields(["durationMs"]);
  return {id: name, kind, durationMs: integer(row.durationMs, `${path}.durationMs`, 1, 6000)};
}
function parseContent(row: Record<string, unknown>, path: string): {snapshot: Record<string, unknown>; path: string} {
  if (row.contentSnapshot !== undefined) {
    for (const k of ["title", "actors", "commands"]) {
      if (row[k] !== undefined) fail(`${path}.${k}`, "固定命令与完整快照不能混用");
    }
    const sub = `${path}.contentSnapshot`;
    return {snapshot: object(row.contentSnapshot, sub, ["schemaVersion", "title", "actors", "commands"]), path: sub};
  }
  return {snapshot: {schemaVersion: 1, title: row.title, actors: row.actors, commands: row.commands}, path};
}
function parseBody(row: Record<string, unknown>, catalog: SceneCatalog, requirePins: boolean): SceneDraft {
  const sceneId = id(row.sceneId, "scene.sceneId");
  const root = `scene.${sceneId}`;
  const ids = identity(row, root);
  if (ids.assetsRevision !== catalog.assetsRevision) fail(`${root}.assetsRevision`, "资产版本和已选清单不符");
  const source = parseSource(row, ids.timelineId, root);
  const resolvedBranchId = id(row.resolvedBranchId, `${root}.resolvedBranchId`);
  const {snapshot, path} = parseContent(row, root);
  const schemaVersion = version(snapshot.schemaVersion, `${path}.schemaVersion`);
  const title = text(snapshot.title, `${path}.title`, 160);
  const catalogAssets = new Map(catalog.assets.map(a => [a.key, a]));
  const catalogActors = new Map(catalog.actors.map(a => [a.appearanceKey, a]));
  const referenced = new Map<string, SceneResourceReference>();
  const declared = new Map<string, ActorAppearance>();
  function mark(a: CatalogAsset, from: string): void {
    if (referenced.has(a.key)) return;
    const {key, sha256, sizeBytes, purpose, fallbackKey} = a;
    referenced.set(key, {key, sha256, sizeBytes, purpose, ...(fallbackKey === undefined ? {} : {fallbackKey})});
    if (fallbackKey !== undefined) use(fallbackKey, from, "actor");
  }
  function use(value: unknown, from: string, purpose: SceneResourceReference["purpose"]): string {
    const key = assetKey(value, from), a = catalogAssets.get(key);
    if (!a || a.purpose !== purpose) fail(from, `缺少登记的 ${purpose} 资源 ${key}`);
    mark(a, from);
    return key;
  }
  const actors = records(snapshot.actors, `${path}.actors`, 0, 64, (v, at): ResolvedActor => {
    const a = parseSceneActor(v, at), configured = catalogActors.get(a.appearanceKey);
    if (!configured || configured.actorId !== a.actorId || configured.renderer !== a.renderer || configured.displayName !== a.displayName) {
      fail(at, "演员身份、显示名或外观与资源登记不符");
    }
    if (declared.has(a.actorId)) fail(`${at}.actorId`, `演员编号重复：${a.actorId}`);
    declared.set(a.actorId, configured);
    use(configured.appearanceKey, `${at}.appearanceKey`, "actor");
    for (const dep of configured.relatedKeys) use(dep, `${at}.relatedKeys`, "actor");
    return a;
  });
  const commands = records(snapshot.commands, `${path}.commands`, 1, maxCommands, (v, at) => command(v, at, (candidate, from) => {
    const k = id(candidate, from);
    const a = declared.get(k);
    if (!a) fail(from, `找不到该场景的演员 ${k}`);
    return a;
  }, use));
  distinct(commands, c => c.id, `${path}.commands`);
  const staged = new Set<string>();
  let hasStage = false, hasLine = false, waitTotal = 0;
  for (const c of commands) {
    const at = `${path}.commands.${c.id}`;
    if (c.kind === "stage") {
      hasStage = true;
      staged.clear();
      for (const a of c.actors) staged.add(a.actorId);
    } else if (c.kind === "line") {
      if (!hasStage) fail(at, "第一句之前需要一个舞台命令");
      hasLine = true;
    } else if (c.kind === "expression" && !staged.has(c.actorId)) fail(at, "演员尚未登台");
    else if (c.kind === "wait") {
      waitTotal += c.durationMs;
      if (waitTotal > 180_000) fail(at, "场景累计停顿超过 180 秒");
    }
  }
  if (!hasLine) fail(`${path}.commands`, "需要至少一句可阅读文本");

  if (referenced.size > 2048) fail(`${root}.resources`, "场景资源超过 2048 项");
  const assets = [...referenced.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  if (row.resources !== undefined || requirePins) {
    const pins = records(row.resources, `${root}.resources`, 1, 2048, parseResourceReference);
    distinct(pins, a => a.key, `${root}.resources`);
    for (const a of pins) {
      const expected = referenced.get(a.key), at = `${root}.resources.${a.key}`;
      if (!expected) fail(at, "此场景未使用该资源");
      if (a.sizeBytes !== expected.sizeBytes || a.sha256 !== expected.sha256 || a.purpose !== expected.purpose || a.fallbackKey !== expected.fallbackKey) {
        fail(at, "资源摘要与锁定版本不一致");
      }
      referenced.delete(a.key);
    }
    if (referenced.size) fail(`${root}.resources`, `缺少场景所需资源：${[...referenced.keys()].join("、")}`);
  }
  return freeze({...ids, ...source, resolvedBranchId, resources: assets,
    contentSnapshot: {schemaVersion, title, actors, commands: commands as [ResolvedCommand, ...ResolvedCommand[]]}});
}

/** Author format can omit resource pins; compilation derives the minimal pinned closure. */
export function parseSceneDraft(value: unknown, catalog: SceneCatalog): SceneDraft {
  return parseBody(object(value, "scene", draftKeys), catalog, false);
}
export function canonicalSceneContent(content: SceneContentSnapshot): string {
  function stable(value: unknown): string {
    if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
    if (value && typeof value === "object") {
      const row = value as Record<string, unknown>;
      return "{" + Object.keys(row).sort().map(k => JSON.stringify(k) + ":" + stable(row[k])).join(",") + "}";
    }
    const encoded = JSON.stringify(value);
    if (encoded === undefined || typeof value === "number" && !Number.isFinite(value)) {
      fail("scene.contentSnapshot", "内容不可规范化为 JSON");
    }
    return encoded;
  }
  return stable(content);
}
export async function hashSceneContent(content: SceneContentSnapshot, digest: ContentDigest): Promise<string> {
  return sha(await digest(canonicalSceneContent(content)), "scene.scriptHash");
}
export async function compileScene(value: unknown, catalog: SceneCatalog, digest: ContentDigest): Promise<ResolvedScene> {
  const draft = parseSceneDraft(value, catalog);
  return freeze({...draft, scriptHash: await hashSceneContent(draft.contentSnapshot, digest)});
}

const cursorKeys = [...versionKeys, "scriptHash", "cursorVersion", "resolvedBranchId", "position"] as const;
export function parseSceneCursor(value: unknown, scene: SceneIdentity & Pick<ResolvedScene, "resolvedBranchId" | "contentSnapshot">): StableSceneCursor {
  const at = `scene.${scene.sceneId}.resumeFrom`;
  const row = object(value, at, cursorKeys);
  const cursorVersion = version(row.cursorVersion, `${at}.cursorVersion`);
  const ids = {...identity(row, at), scriptHash: sha(row.scriptHash, `${at}.scriptHash`), resolvedBranchId: id(row.resolvedBranchId, `${at}.resolvedBranchId`)};
  for (const k of [...versionKeys, "scriptHash", "resolvedBranchId"] as const) {
    if (ids[k] !== scene[k]) fail(`${at}.${k}`, "游标不属于该场景、版本、分支或时间线");
  }
  const p = object(row.position, `${at}.position`);
  const kind = choice(p.kind, `${at}.position.kind`, ["scene-start", "line-start", "scene-end"]);
  object(row.position, `${at}.position`, kind === "line-start" ? ["kind", "lineCommandId"] : ["kind"]);
  if (kind !== "line-start") return freeze({...ids, cursorVersion, position: {kind}});
  const lineCommandId = id(p.lineCommandId, `${at}.position.lineCommandId`);
  if (!scene.contentSnapshot.commands.some(c => c.kind === "line" && c.id === lineCommandId)) fail(`${at}.position.lineCommandId`, "游标须指向稳定句首");
  return freeze({...ids, cursorVersion, position: {kind, lineCommandId}});
}

/** Player ingress: verifies immutable content and asset pins; never substitutes any latest version. */
export async function resolveScene(value: unknown, catalog: SceneCatalog, digest: ContentDigest): Promise<ResolvedScene> {
  const row = object(value, "scene", [...draftKeys, "scriptHash", "resumeFrom"]);
  const draft = parseBody(row, catalog, true);
  const scriptHash = sha(row.scriptHash, `scene.${draft.sceneId}.scriptHash`);
  if (scriptHash !== await hashSceneContent(draft.contentSnapshot, digest)) fail(`scene.${draft.sceneId}.scriptHash`, "固定内容摘要不符");
  const scene = {...draft, scriptHash};
  if (row.resumeFrom === undefined) return freeze(scene);
  return freeze({...scene, resumeFrom: parseSceneCursor(row.resumeFrom, scene)});
}
