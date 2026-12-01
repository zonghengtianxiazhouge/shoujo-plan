import type { EngineSnapshot } from "../core/world.ts";
import { readManualSave } from "../storage/schemas.ts";

export function onManualImport(input: HTMLInputElement, install: (snapshot: EngineSnapshot) => void,
  failed: (error: unknown) => void): void {
  let latest = 0;
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    const request = ++latest;
    input.value = "";
    try {
      const text = await file.text();
      if (request === latest) install(readManualSave(text));
    } catch (error) {
      if (request === latest) failed(error);
    }
  });
}
