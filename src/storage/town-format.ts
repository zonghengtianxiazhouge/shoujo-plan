// A new player storage generation starts in isolated slots. Envelope versions
// describe files, not slots, and are checked even inside the current slot.
export const TOWN_STORAGE_GENERATION = 3;
const suffix = ".v" + TOWN_STORAGE_GENERATION;
export const TOWN_RUNTIME_KEY = "shoujo.town.player.runtime" + suffix;
export const TOWN_ARCHIVE_KEY = "shoujo.town.life-archives" + suffix;
export const TOWN_TIMELINES_KEY = "shoujo.town.timelines" + suffix;

export const TOWN_SAVE = {kind: "shoujo.town.save", version: 2} as const;
export const TOWN_PROGRESS = {kind: "shoujo.town.progress", version: 2} as const;
