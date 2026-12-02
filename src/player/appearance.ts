export type Theme = "light" | "dark" | "system";
export type TextSize = "standard" | "large";
export type Motion = "full" | "reduced";

type Appearance = {
  version: 1;
  theme: Theme;
  textSize: TextSize;
  motion: Motion;
  wallpaper: string;
};

export const APPEARANCE_KEY = "shoujo.player.appearance.v1";
const maxImageBytes = 2 * 1024 * 1024;
const defaults: Appearance = { version: 1, theme: "light", textSize: "standard", motion: "full", wallpaper: "" };

function imageType(bytes: Uint8Array) {
  if ([137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b)) return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  const tag = (start: number) => String.fromCharCode(...bytes.subarray(start, start + 4));
  return tag(0) === "RIFF" && tag(8) === "WEBP" ? "image/webp" : "";
}

function validWallpaper(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 32 + 4 * Math.ceil(maxImageBytes / 3)) return false;
  const comma = value.indexOf(",");
  const header = value.slice(0, comma);
  if (!/^data:image\/(?:png|jpeg|webp);base64$/.test(header)) return false;
  const data = value.slice(comma + 1);
  if (data.length < 16 || data.length % 4 !== 0 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(data)) return false;
  const size = data.length / 4 * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (size > maxImageBytes) return false;
  const prefix = Uint8Array.from(atob(data.slice(0,16)), c => c.charCodeAt(0));
  return header === "data:" + imageType(prefix) + ";base64";
}

function readAppearance(): Appearance {
  try {
    const raw = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null") as Partial<Appearance> | null;
    if (raw?.version === 1) return {
      version: 1,
      theme: raw.theme === "dark" || raw.theme === "system" ? raw.theme : "light",
      textSize: raw.textSize === "large" ? "large" : "standard",
      motion: raw.motion === "reduced" ? "reduced" : "full",
      wallpaper: validWallpaper(raw.wallpaper) ? raw.wallpaper : "",
    };
  } catch { /* Storage can be blocked for local files. The appearance still works in this document. */ }
  return { ...defaults };
}

function readImage(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(new Error("未能读取这张图片。"));
    reader.readAsDataURL(file);
  });
}

export function createAppearance() {
  let value = readAppearance();
  let imageRequest = 0;
  let appliedWallpaper: string | undefined;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;

  function apply() {
    root.dataset.theme = value.theme === "system" ? (dark.matches ? "dark" : "light") : value.theme;
    root.dataset.motion = reduced.matches ? "reduced" : value.motion;
    root.dataset.textSize = value.textSize;
    if (appliedWallpaper !== value.wallpaper) {
      appliedWallpaper = value.wallpaper;
      root.style.setProperty("--ui-wallpaper", value.wallpaper ? 'url("' + value.wallpaper + '")' : "none");
      root.toggleAttribute("data-wallpaper", Boolean(value.wallpaper));
    }
  }

  function update(patch: Partial<Omit<Appearance, "version">>): boolean {
    value = { ...value, ...patch };
    apply();
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(value)); return true; }
    catch { return false; }
  }

  async function setWallpaper(file: File): Promise<boolean | undefined> {
    const request = ++imageRequest;
    try {
      if (!file.size || file.size > maxImageBytes) throw new Error("请选择不超过 2 MB 的 PNG、JPEG 或 WebP 图片。");
      const type = imageType(new Uint8Array(await file.slice(0,12).arrayBuffer()));
      if (!type) throw new Error("请选择 PNG、JPEG 或 WebP 图片。");
      if (request !== imageRequest) return;
      const source = await readImage(new Blob([file], { type }));
      if (request !== imageRequest) return;
      const image = new Image();
      image.src = source;
      try { await image.decode(); }
      catch { throw new Error("这张图片无法打开，请重新选择。"); }
      if (request === imageRequest) return update({ wallpaper: source });
    } catch (error) {
      if (request === imageRequest) throw error;
    }
  }

  dark.addEventListener("change", apply);
  reduced.addEventListener("change", apply);
  apply();
  return {
    get value(): Readonly<Appearance> { return value; },
    setTheme: (theme: Theme) => update({ theme }),
    setTextSize: (textSize: TextSize) => update({ textSize }),
    setMotion: (motion: Motion) => update({ motion }),
    setWallpaper,
    clearWallpaper() { ++imageRequest; return update({ wallpaper: "" }); },
    destroy() {
      ++imageRequest;
      dark.removeEventListener("change", apply);
      reduced.removeEventListener("change", apply);
    },
  };
}
