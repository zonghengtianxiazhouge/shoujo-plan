export type Theme = "light" | "dark" | "system";
export type TextSize = "standard" | "large";
export type Motion = "full" | "reduced";

type Appearance = {
  version: 1;
  theme: Theme;
  textSize: TextSize;
  motion: Motion;
  // Keep an existing v1 value on disk. It is never decoded or applied to the scene.
  wallpaper?: string;
};

export const APPEARANCE_KEY = "shoujo.player.appearance.v1";
const maxImageBytes = 2 * 1024 * 1024;
const defaults: Appearance = { version: 1, theme: "light", textSize: "standard", motion: "full" };

function readAppearance(): Appearance {
  try {
    const raw = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null") as Partial<Appearance> | null;
    if (raw?.version === 1) return {
      version: 1,
      theme: raw.theme === "dark" || raw.theme === "system" ? raw.theme : "light",
      textSize: raw.textSize === "large" ? "large" : "standard",
      motion: raw.motion === "reduced" ? "reduced" : "full",
      ...(typeof raw.wallpaper === "string" && raw.wallpaper.length <= 32 + 4 * Math.ceil(maxImageBytes / 3) ? { wallpaper: raw.wallpaper } : {}),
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
