import type { TownMoment } from "./town.ts";

export type Mode = "scene" | "text";
export type SceneKey = "classroom" | "room" | "street" | "shop" | "unpictured";
export type Pose = "stand" | "sit" | "write" | "read" | "walk" | "sleep" | "drink" | "eat" | "talk" | "browse";
export type Light = "morning" | "day" | "evening" | "night";
export type Weather = "dry" | "rain";

export interface VisiblePerson {
  readonly appearance: "girl" | "student" | "clerk";
  readonly name: string;
  readonly activity: string;
  readonly pose: Pose;
  readonly speaking: boolean;
  readonly talkingTo?: string;
  readonly travelProgress: number;
}
export interface Observation {
  readonly town?: TownMoment;
  readonly station?: string;
  readonly time: number;
  readonly rate: number;
  readonly offlineRate: number;
  readonly paused: boolean;
  /** Visual hold is separate from the player's saved manual pause. */
  readonly presentationHeld?: boolean;
  readonly place: string;
  readonly scene: SceneKey;
  readonly light: Light;
  readonly weather: Weather;
  /** Actual explicit weather or observed rain; absent instead of inferring a clear sky. */
  readonly weatherLabel?: "晴" | "阴" | "雨";
  readonly people: readonly [VisiblePerson, ...VisiblePerson[]];
  readonly paragraphs: readonly string[];
}
export interface Moment { readonly at: number; readonly text: string }
export interface Notebook { readonly memories: readonly Moment[]; readonly history: readonly Moment[] }
export type Command =
  | { type: "say"; text: string }
  | { type: "intervene"; power: string }
  | { type: "pause"; paused: boolean }
  | { type: "rate"; channel: "online" | "offline"; rate: number };
export type Feedback = { speaker: "少女" | "观察" | "神权"; text: string; accepted: boolean };
// Neither renderer gets the command port, the engine, or a save document.
export interface Renderer { render(observation: Observation): void }
