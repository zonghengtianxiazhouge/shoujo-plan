import type { Mode } from "./types.ts";

export const MODE_KEY = "shoujo.observation.view.v1";
export class ViewState {
  mode: Mode;
  constructor(preference: string | null) { this.mode = preference === "text" ? "text" : "scene"; }
  select(mode: Mode): void { this.mode = mode; }
}
