// Original 24 px monoline glyphs. Maps, panels and both views share one vocabulary.
const paths = {
  observe:'<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  town:'<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14m6-12v14"/>',
  people:'<circle cx="10" cy="8" r="3.2"/><path d="M3.3 20v-2.2a6.7 6.7 0 0 1 13.4 0V20M16 5.3a3 3 0 0 1 0 5.4m2 2.3a5 5 0 0 1 3 4.7"/>',
  memory:'<path d="M5 4h14v16l-7-4-7 4Z"/><path d="M9 8h6m-6 3h4"/>',
  history:'<path d="M3 10a9 9 0 1 1 1.2 7M3 4.8v5.4h5.4M12 7v5l3.7 2.2"/>',
  settings:'<path d="M4 7h3m5 0h8M4 17h9m5 0h2"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  scene:'<path d="m12 2.8 8.4 4.8v8.8L12 21.2l-8.4-4.8V7.6ZM3.6 7.6 12 12.4l8.4-4.8M12 12.4v8.8"/>',
  text:'<path d="M4 5h16M4 10h12M4 15h16M4 20h9"/>',
  place:'<path d="M19 10c0 4.9-7 10.7-7 10.7S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  activity:'<path d="m5 15-1 5 5-1L20.2 7.8a2 2 0 0 0-4-4L5 15Zm9-9 4 4"/>',
  speech:'<path d="M4 4.5h16v12H9l-5 4v-16Z"/><path d="M8 9h8m-8 3h5"/>',
  divine:'<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19"/>',
  moon:'<path d="M20.7 14A8.9 8.9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z"/>',
  rain:'<path d="M6 14a4 4 0 0 1-.3-8 6 6 0 0 1 11-1 4.6 4.6 0 0 1 .3 9M8 16l-1 3m6-3-1 3m6-3-1 3"/>',
  send:'<path d="m3 10 18-7-6.5 18-3.6-7.9L3 10Zm7.9 3.1L21 3"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  pause:'<path d="M8 5v14m8-14v14"/>',
  play:'<path d="m7 4 12 8-12 8Z"/>',
  save:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  load:'<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
} as const;
export type Icon = keyof typeof paths;
export function icon(name: Icon): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
