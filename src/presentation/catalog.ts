import type { ActorAppearance, CatalogAsset, ResolvedActor, SceneCatalog, SceneResourceReference } from "./types.ts";
import { choice, distinct, fail, freeze, id, integer, object, records, sha, text, version } from "./validation.ts";

const purposes = ["background", "actor", "cg", "bgm", "ambience", "sfx", "voice"] as const;
const renderers = ["live2d", "gltf", "portrait"] as const;
const fields = ["key", "sha256", "sizeBytes", "purpose", "fallbackKey"] as const;
const maxAssetBytes = 512 * 1024 * 1024;
const safeSegment = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u;
const reservedDevice = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/iu;
function relativePath(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length > 400 ||
      !value.split("/").every(segment => safeSegment.test(segment) && !/[. ]$/u.test(segment) && !reservedDevice.test(segment))) {
    fail(path, "需要本地资源相对键，不能是 URL、绝对路径或目录跳转");
  }
  return value;
}
export function assetKey(value: unknown, path: string): string {
  const key = relativePath(value, path);
  if (!key.startsWith("content/") && !key.startsWith("life3d/")) fail(path, "资源须在既有 content/ 或 life3d/ 登记空间内");
  return key;
}
function purposeAllowed(key: string, purpose: SceneResourceReference["purpose"]): boolean {
  const family = key.split("/")[1];
  const ext = key.split(".").at(-1)?.toLowerCase();
  const picture = ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp" || ext === "avif";
  const sound = ext === "ogg" || ext === "wav" || ext === "mp3" || ext === "m4a";
  if (purpose === "actor") {
    if (key.startsWith("life3d/")) return ext === "glb";
    if (family === "models") return ext === "glb"; // The adapter separately rejects external buffer/texture URIs.
    if (family === "portraits") return ext === "png" || ext === "webp" || ext === "avif";
    return family === "live2d" && (ext === "moc3" || ext === "json" || ext === "png" || ext === "webp");
  }
  if (!key.startsWith("content/")) return false;
  if (purpose === "background") return family === "backgrounds" && picture;
  if (purpose === "cg") return family === "cg" && (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp" || ext === "webm");
  return sound && (purpose === "ambience" || purpose === "sfx" ? family === "sound" : family === purpose);
}
function resourceFields(row: Record<string, unknown>, path: string): SceneResourceReference {
  const key = assetKey(row.key, `${path}.key`), purpose = choice(row.purpose, `${path}.purpose`, purposes);
  if (!purposeAllowed(key, purpose)) fail(`${path}.key`, "资源目录或文件类型与用途不匹配");
  if (row.fallbackKey !== undefined && purpose !== "actor") fail(`${path}.fallbackKey`, "首版仅演员支持已登记的立绘回退");
  return {key, purpose, sha256: sha(row.sha256, `${path}.sha256`), sizeBytes: integer(row.sizeBytes, `${path}.sizeBytes`, 1, maxAssetBytes),
    ...(row.fallbackKey === undefined ? {} : {fallbackKey: assetKey(row.fallbackKey, `${path}.fallbackKey`)})};
}
export function parseResourceReference(value: unknown, path: string): SceneResourceReference {
  return resourceFields(object(value, path, fields), path);
}
export function actorFields(row: Record<string, unknown>, path: string): ResolvedActor {
  return {actorId: id(row.actorId, `${path}.actorId`), displayName: text(row.displayName, `${path}.displayName`, 80),
    appearanceKey: assetKey(row.appearanceKey, `${path}.appearanceKey`), renderer: choice(row.renderer, `${path}.renderer`, renderers)};
}
const actorKeys = ["actorId", "displayName", "appearanceKey", "renderer"] as const;
export function parseSceneActor(value: unknown, path: string): ResolvedActor {
  return actorFields(object(value, path, actorKeys), path);
}
function catalogAsset(value: unknown, path: string): CatalogAsset {
  const row = object(value, path, [...fields, "actorId"]);
  const base = resourceFields(row, path);
  if (base.purpose === "actor") return {...base, actorId: id(row.actorId, `${path}.actorId`)};
  if (row.actorId !== undefined) fail(`${path}.actorId`, "非演员资源不能指定演员");
  return base;
}
function appearance(value: unknown, path: string): ActorAppearance {
  const row = object(value, path, [...actorKeys, "expressions", "motions", "relatedKeys"]);
  const expressions = records(row.expressions, `${path}.expressions`, 1, 128, id);
  const motions = records(row.motions, `${path}.motions`, 0, 128, id);
  const relatedKeys = records(row.relatedKeys, `${path}.relatedKeys`, 0, 512, assetKey);
  distinct(expressions, x => x, `${path}.expressions`);
  distinct(motions, x => x, `${path}.motions`);
  distinct(relatedKeys, x => x, `${path}.relatedKeys`);
  if (!expressions.includes("neutral")) fail(`${path}.expressions`, "须登记 neutral 回退");
  return {...actorFields(row, path), expressions, motions, relatedKeys};
}
export function parseSceneCatalog(value: unknown): SceneCatalog {
  const row = object(value, "catalog", ["schemaVersion", "assetsRevision", "actors", "assets"]);
  const schemaVersion = version(row.schemaVersion, "catalog.schemaVersion");
  const assetsRevision = id(row.assetsRevision, "catalog.assetsRevision");
  const actors = records(row.actors, "catalog.actors", 0, 512, appearance);
  const assets = records(row.assets, "catalog.assets", 0, 10000, catalogAsset);
  distinct(actors, a => a.appearanceKey, "catalog.actors");
  distinct(assets, a => a.key.toLowerCase(), "catalog.assets"); // Windows cannot stage case-colliding files.
  const byKey = new Map(assets.map(a => [a.key, a]));
  for (const a of assets) {
    if (a.fallbackKey === undefined) continue;
    const fallback = byKey.get(a.fallbackKey);
    if (!fallback || fallback.purpose !== "actor" || fallback.actorId !== a.actorId ||
        !fallback.key.startsWith("content/portraits/") || fallback.fallbackKey !== undefined) {
      fail(`catalog.assets.${a.key}.fallbackKey`, "回退必须是同演员的独立登记立绘");
    }
  }
  for (const a of actors) {
    const path = `catalog.actors.${a.actorId}.${a.appearanceKey}`;
    const entry = byKey.get(a.appearanceKey);
    if (!entry || entry.purpose !== "actor" || entry.actorId !== a.actorId) fail(`${path}.appearanceKey`, "缺少该演员的登记资源");
    const valid = a.renderer === "gltf" ? (entry.key.startsWith("life3d/") || entry.key.startsWith("content/models/")) && /\.glb$/iu.test(entry.key)
      : a.renderer === "portrait" ? entry.key.startsWith("content/portraits/") && entry.fallbackKey === undefined
        : entry.key.startsWith("content/live2d/") && entry.key.endsWith(".model3.json");
    if (!valid) fail(`${path}.renderer`, "演员资源与渲染类型不匹配");
    if (a.renderer === "live2d" ? a.relatedKeys.length < 2 : a.relatedKeys.length !== 0) {
      fail(`${path}.relatedKeys`, "Live2D 须登记 MOC 与纹理；其他类型无需附属文件");
    }
    const directory = entry.key.slice(0, entry.key.lastIndexOf("/") + 1);
    for (const key of a.relatedKeys) {
      const asset = byKey.get(key);
      if (!asset || asset.purpose !== "actor" || asset.actorId !== a.actorId || asset.fallbackKey !== undefined ||
          !key.startsWith(directory) || key === entry.key) {
        fail(`${path}.relatedKeys.${key}`, "附属资源须登记于同演员模型目录");
      }
    }
  }
  return freeze({schemaVersion, assetsRevision, actors, assets});
}

/** Compare against the actual G0 staged manifest, whose builder/host verifies bytes. No I/O here. */
export function assertPackagedCatalog(catalog: SceneCatalog, manifest: unknown): void {
  const root = object(manifest, "manifest");
  version(root.version, "manifest.version");
  const files = object(root.files, "manifest.files");
  for (const asset of catalog.assets) {
    const path = `manifest.files.${asset.key}`;
    const manifestAsset = object(Object.hasOwn(files, asset.key) ? files[asset.key] : undefined, path);
    const kind = asset.key.startsWith("life3d/") ? "models" : asset.key.split("/")[1];
    if (manifestAsset.kind !== kind || manifestAsset.size !== asset.sizeBytes || manifestAsset.sha256 !== asset.sha256) {
      fail(path, "打包资源类型、大小或哈希与发行清单不一致");
    }
  }
}

/** Validate data dependencies after reading the exact model JSON from the registered pack. */
export function assertCubismModelFiles(catalog: SceneCatalog, appearanceKey: string, modelJson: unknown): void {
  const where = `model3.${appearanceKey}`;
  const actor = catalog.actors.find(a => a.appearanceKey === appearanceKey && a.renderer === "live2d");
  if (!actor) fail(where, "未登记 Live2D 模型");
  const root = object(modelJson, where, ["Version", "FileReferences", "Groups", "HitAreas", "Layout"]);
  if (root.Version !== 3) fail(`${where}.Version`, "仅支持 Cubism model3 格式");
  const at = `${where}.FileReferences`;
  const references = object(root.FileReferences, at, ["Moc", "Textures", "Physics", "Pose", "DisplayInfo", "UserData", "Expressions", "Motions"]);
  const directory = appearanceKey.slice(0, appearanceKey.lastIndexOf("/") + 1);
  const used = new Set<string>(), allowed = new Set(actor.relatedKeys);
  function add(value: unknown, path: string, suffixes: readonly string[]): void {
    const file = relativePath(value, path);
    if (!suffixes.some(s => file.endsWith(s))) fail(path, "Cubism 关联文件类型不匹配");
    const key = assetKey(directory + file, path);
    if (!allowed.has(key)) fail(path, `未登记 Cubism 关联文件 ${key}`);
    used.add(key);
  }
  add(references.Moc, `${at}.Moc`, [".moc3"]);
  records(references.Textures, `${at}.Textures`, 1, 128, (v, p) => add(v, p, [".png", ".webp"]));
  for (const [field, suffix] of [["Physics", ".physics3.json"], ["Pose", ".pose3.json"], ["DisplayInfo", ".cdi3.json"], ["UserData", ".userdata3.json"]] as const) {
    if (references[field] !== undefined) add(references[field], `${at}.${field}`, [suffix]);
  }
  if (references.Expressions !== undefined) {
    records(references.Expressions, `${at}.Expressions`, 0, 128, (v, p) => {
      const r = object(v, p, ["Name", "File"]);
      text(r.Name, `${p}.Name`, 128);
      add(r.File, `${p}.File`, [".exp3.json"]);
    });
  }
  if (references.Motions !== undefined) {
    const groups = object(references.Motions, `${at}.Motions`);
    if (Object.keys(groups).length > 128) fail(`${at}.Motions`, "动作组过多");
    for (const [name, items] of Object.entries(groups)) {
      const group = `${at}.Motions.${name}`;
      text(name, group, 128);
      records(items, group, 0, 512, (v, p) => {
        // Audio cues go through the scene's registered channels, not model-owned sound URLs.
        const r = object(v, p, ["File", "FadeInTime", "FadeOutTime"]);
        add(r.File, `${p}.File`, [".motion3.json"]);
      });
    }
  }
  for (const key of allowed) if (!used.has(key)) fail(`${where}.relatedKeys.${key}`, "登记的文件未被模型引用");
}
