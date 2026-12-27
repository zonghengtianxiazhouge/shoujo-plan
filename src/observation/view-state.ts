import type { Mode } from "./types.ts";

export class ViewState {
  mode: Mode;
  constructor(preference: string | null) { this.mode = preference === "text" ? "text" : "scene"; }
  select(mode: Mode): void { this.mode = mode; }
}
