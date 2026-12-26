export type Theme = "light" | "dark" | "system";
export type TextSize = "standard" | "large";
export type Motion = "full" | "reduced";

type Appearance = {
  version: 1;
  theme: Theme;
  textSize: TextSize;
  motion: Motion;
};

export const APPEARANCE_KEY = "shoujo.player.appearance.v1";
// Old settings can contain a multi-megabyte image. Keep them untouched until
// the player chooses to remove it. Changes in the meantime are only controls.
const controlsKey = APPEARANCE_KEY + ".controls";
const defaults: Appearance = { version: 1, theme: "light", textSize: "standard", motion: "full" };

function readAppearance(): {legacy:boolean;value:Appearance} {
  try {
    const previous = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null");
    const legacy = previous?.version === 1 && typeof previous.wallpaper === "string" && previous.wallpaper.length > 0;
    let raw = previous as Partial<Appearance> | null;
    if (legacy) try {
      const controls = JSON.parse(localStorage.getItem(controlsKey) ?? "null");
      if (controls?.version === 1) raw = controls;
    } catch { /* A broken override must not cause replacement of the original. */ }
    if (raw?.version === 1) return {legacy, value: {
      version: 1,
      theme: raw.theme === "dark" || raw.theme === "system" ? raw.theme : "light",
      textSize: raw.textSize === "large" ? "large" : "standard",
      motion: raw.motion === "reduced" ? "reduced" : "full",
    }};
  } catch { /* Storage can be blocked for local files. The appearance still works in this document. */ }
  return {legacy:false, value:{ ...defaults }};
}

export function createAppearance() {
  let {value,legacy} = readAppearance();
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
    try { localStorage.setItem(legacy ? controlsKey : APPEARANCE_KEY, JSON.stringify(value)); return true; }
    catch { return false; }
  }

  dark.addEventListener("change", apply);
  reduced.addEventListener("change", apply);
  apply();
  return {
    get value(): Readonly<Appearance> { return value; },
    get hasLegacyWallpaper() { return legacy; },
    clearLegacyWallpaper() {
      if (!legacy) return true;
      try {
        const previous = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null");
        if (previous?.version !== 1) return false;
        delete previous.wallpaper;
        localStorage.setItem(APPEARANCE_KEY,JSON.stringify({...previous,...value}));
        legacy=false;
        localStorage.removeItem(controlsKey);
        return true;
      } catch { return false; }
    },
    setTheme: (theme: Theme) => update({ theme }),
    setTextSize: (textSize: TextSize) => update({ textSize }),
    setMotion: (motion: Motion) => update({ motion }),
    destroy() {
      dark.removeEventListener("change", apply);
      reduced.removeEventListener("change", apply);
    },
  };
}
