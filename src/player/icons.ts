// Original 24 px monoline glyphs. Maps, panels and both views share one vocabulary.
const paths = {
  pencil:'<path d="M4 20l1.1-4.7L17 3.4a1.6 1.6 0 0 1 2.2 0l1.4 1.4a1.6 1.6 0 0 1 0 2.2L8.7 18.9ZM14.8 5.6l3.6 3.6M5.5 15l3.5 3.5M13 20h7"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  observe:'<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  town:'<path d="m2.5 6 6-2 7 2 6-2v14l-6 2-7-2-6 2ZM8.5 4v4m0 7v3m7-12v3m0 6v5"/><path stroke-dasharray="1 2.4" d="M5 14q5-6 10-2l4-3"/><circle cx="18.5" cy="9.5" r="1"/>',
  people:'<circle cx="10" cy="8" r="3.2"/><path d="M3.3 20v-2.2a6.7 6.7 0 0 1 13.4 0V20M16 5.3a3 3 0 0 1 0 5.4m2 2.3a5 5 0 0 1 3 4.7"/>',
  memory:'<path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2Zm2 13h12M3 7h4M3 11h4M3 15h4"/><path fill="currentColor" stroke-width="1" d="M12 3v8l2-2 2 2V3"/>',
  history:'<path d="M3 10a9 9 0 1 1 1.2 7M3 4.8v5.4h5.4M12 7v5l3.7 2.2"/>',
  settings:'<path d="M10 2h4l.6 2.5 2 .9L19 4.3l2.4 3.4-1.8 2 .2 2.1 2 1.6-1.2 4-2.8-.2-1.6 1.5-.1 2.6-4 1-1.3-2.3-2.2-.7-2.3 1.3-2.7-3.2 1.2-2.4-.7-2-2.3-1.3.9-4 2.7-.3L7 5.7 7 3.4Z"/><circle cx="12" cy="12" r="3.7"/>',
  place:'<path d="M19 10c0 4.9-7 10.7-7 10.7S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  activity:'<path d="m5 15-1 5 5-1L20.2 7.8a2 2 0 0 0-4-4L5 15Zm9-9 4 4"/>',
  speech:'<path d="M6.3 17.3C3.7 16 2 13.8 2 11.1 2 6.7 6.5 3 12 3s10 3.7 10 8.1-4.6 8-10 8c-.9 0-1.7-.1-2.5-.3L4 21Z"/><path stroke-width="2.3" d="M8 11h.1m3.9 0h.1m3.9 0h.1"/>',
  divine:'<path d="M16 2q.8 6.3 6 7.2-5.2 1-6 6.8-1.2-5.8-6-6.8Q15 8 16 2ZM2 18l6-5.5M5 22l6.5-7M5 4v4M3 6h4"/>',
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
