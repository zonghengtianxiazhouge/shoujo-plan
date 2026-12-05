/** G1 presentation data. No simulation or UI dependencies. */
export type SceneMode = "live" | "replay" | "preview";
export type NonEmpty<T> = readonly [T, ...T[]];
export type Sha256 = string;
export type Renderer = "live2d" | "gltf" | "portrait";
export type ResourcePurpose = "background" | "actor" | "cg" | "bgm" | "ambience" | "sfx" | "voice";
export type AudioChannel = "bgm" | "ambience" | "sfx";
export interface SceneIdentity {
  readonly timelineId: string;
  readonly sceneInstanceId: string;
  readonly sceneId: string;
  readonly scriptVersion: string;
  readonly scriptHash: Sha256;
  readonly assetsRevision: string;
}
export interface ResolvedActor {
  readonly actorId: string;
  readonly displayName: string;
  readonly appearanceKey: string;
  readonly renderer: Renderer;
}
export interface ActorPose {
  readonly actorId: string;
  readonly slot: "left" | "center" | "right";
  readonly visible: boolean;
  readonly expression: string;
  readonly motion?: string;
  readonly facing: "left" | "front" | "right";
  readonly emphasis: "speaking" | "listening" | "none";
}
export type ResolvedCommand =
  | {readonly id: string; readonly kind: "stage"; readonly backgroundKey: string;
      readonly actors: readonly ActorPose[]; readonly framing: "wide" | "medium" | "close-left" | "close-right"}
  | {readonly id: string; readonly kind: "line"; readonly style: "dialogue" | "narration" | "inner-voice";
      readonly actorId?: string; readonly text: string; readonly voiceKey?: string}
  | {readonly id: string; readonly kind: "expression"; readonly actorId: string; readonly expression: string; readonly motion?: string}
  | {readonly id: string; readonly kind: "audio"; readonly channel: AudioChannel; readonly action: "play" | "stop";
      readonly assetKey?: string; readonly fadeMs: number}
  | {readonly id: string; readonly kind: "cg"; readonly action: "show" | "hide"; readonly assetKey?: string;
      readonly transition: "cut" | "fade" | "crossfade"; readonly durationMs: number}
  | {readonly id: string; readonly kind: "wait"; readonly durationMs: number};
export interface SceneContentSnapshot {
  readonly schemaVersion: 1;
  readonly title: string;
  readonly actors: readonly ResolvedActor[];
  readonly commands: NonEmpty<ResolvedCommand>;
}
export interface SceneResourceReference {
  readonly key: string;
  readonly sha256: Sha256;
  readonly sizeBytes: number;
  readonly purpose: ResourcePurpose;
  readonly fallbackKey?: string;
}
export interface CatalogAsset extends SceneResourceReference {
  /** Actor assets, including a portrait fallback and model dependencies, belong to one actor. */
  readonly actorId?: string;
}
export interface ActorAppearance extends ResolvedActor {
  readonly expressions: readonly string[];
  readonly motions: readonly string[];
  /** Relative model files must be registered individually and pinned by the scene. */
  readonly relatedKeys: readonly string[];
}
export interface SceneCatalog {
  readonly schemaVersion: 1;
  readonly assetsRevision: string;
  readonly actors: readonly ActorAppearance[];
  readonly assets: readonly CatalogAsset[];
}
export interface StableSceneCursor extends SceneIdentity {
  readonly cursorVersion: 1;
  readonly resolvedBranchId: string;
  readonly position:
    | {readonly kind: "scene-start"}
    | {readonly kind: "line-start"; readonly lineCommandId: string}
    | {readonly kind: "scene-end"};
}
export type SceneSource = {readonly mode: "live" | "replay"; readonly sourceFactIds: NonEmpty<string>}
  | {readonly mode: "preview"; readonly sourceFactIds: readonly []};
export type ResolvedScene = SceneIdentity & SceneSource & {
  readonly resolvedBranchId: string;
  readonly resources: readonly SceneResourceReference[];
  readonly contentSnapshot: SceneContentSnapshot;
  readonly resumeFrom?: StableSceneCursor;
};
export type SceneDraft = Omit<ResolvedScene, "scriptHash" | "resumeFrom"> & SceneSource;
export type ContentDigest = (canonicalText: string) => string | Promise<string>;
