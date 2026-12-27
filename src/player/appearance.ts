export type Theme = "light" | "dark" | "system";
export type TextSize = "standard" | "large";
export type Motion = "full" | "reduced";

type Appearance = {
  version: 2;
  theme: Theme;
  textSize: TextSize;
  motion: Motion;
};

export const APPEARANCE_KEY = "shoujo.player.appearance.v2";
const defaults: Appearance = { version: 2, theme: "light", textSize: "standard", motion: "full" };

function readAppearance(): Appearance {
  try {
    const raw = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null");
    if (raw?.version === 2) return {
      version: 2,
      theme: raw.theme === "dark" || raw.theme === "system" ? raw.theme : "light",
      textSize: raw.textSize === "large" ? "large" : "standard",
      motion: raw.motion === "reduced" ? "reduced" : "full",
    };
  } catch { /* Storage can be blocked for local files. The appearance still works in this document. */ }
  return { ...defaults };
}

export function createAppearance() {
  let value = readAppearance();
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;

  function apply() {
    root.dataset.theme = value.theme === "system" ? (dark.matches ? "dark" : "light") : value.theme;
    root.dataset.motion = reduced.matches ? "reduced" : value.motion;
    root.dataset.textSize = value.textSize;
  }

  function update(patch: Partial<Omit<Appearance, "version">>): boolean {
    value = { ...value, ...patch };
    apply();
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(value)); return true; }
    catch { return false; }
  }

  dark.addEventListener("change", apply);
  reduced.addEventListener("change", apply);
  apply();
  return {
    get value(): Readonly<Appearance> { return value; },
    setTheme: (theme: Theme) => update({ theme }),
    setTextSize: (textSize: TextSize) => update({ textSize }),
    setMotion: (motion: Motion) => update({ motion }),
    destroy() {
      dark.removeEventListener("change", apply);
      reduced.removeEventListener("change", apply);
    },
  };
}
