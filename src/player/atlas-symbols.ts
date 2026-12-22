const mapSigns:Record<string,string>={
   target:'M2 12h4m12 0h4M12 2v4m0 12v4M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0Zm5 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z',
   book:'M20 17H6a2 2 0 0 0 0 4h14V3H6Q4 3 4 5v14M9 3v9l3-2 3 2V3M18 17v4',
   time:'M2.5 12a9.5 9.5 0 1 0 19 0 9.5 9.5 0 0 0-19 0ZM12 5v7l5 3',
   shrine:'M2 4q10 2.6 20 0l-1.2 2.6Q12 8.8 3.2 6.6ZM3.8 11.5h16.4M7.8 7.4 6.5 21M16.2 7.4 17.5 21M12 8v3M5 21h3m8 0h3',
   home:'m2 11 10-8 10 8M5 9.2V21h14V9.2M9 21v-7h6v7M16 5.8V4h3v4.2',
   school:'M2 21h20M4 21V9l8-5 8 5v12M12 4V1.8h4V4h-4M10 21v-5h4v5M7 12v1m10-1v1M7 16v1m10-1v1M10.2 10a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 0 0-3.6 0Z',
   wheel:'M4 11a8 8 0 1 0 16 0 8 8 0 0 0-16 0ZM12 3v16M4 11h16M6.4 5.4l11.2 11.2m0-11.2L6.4 16.6M1.5 20.5q3 2 5.2 0t5.4 0 5.2 0 5.2 0',
   train:'M5 17V6q0-3 3-3h8q3 0 3 3v11l-2 1.5H7ZM5 11h14M5 7h14m-7 0v4M8.5 14.7h.7m5.6 0h.7M8 18.5 5 22m11-3.5 3 3.5M6.5 20.8h11',
   park:'M6 16c-5-1-4.6-8 .2-9.1A6 6 0 0 1 17.9 8C23 9.2 22 16.3 17 16.3H6ZM12 21V9m0 4-2.5-2.5m2.5 4 3.2-3.2M6 21h12',
   fieldrice:'M3 21 19 5M7 16C2 16 2 12 3 9q5 2 4 7Zm5-5c-5 0-5-4-4-7q5 2 4 7Zm-3 4c0 5 4 5 7 4q-2-5-7-4Zm5-5c0 5 4 5 7 4q-2-5-7-4Zm1-2q0-5 6-6 0 6-6 6Z',
   wood:'M5.5 10 9 3h6l3.5 7M2 20l5.5-10L13 20Zm9-3 4.5-7L21 20h-8M5 20v2m13-2v2',
   gate:'M2 21h20M3 5h4v16H3zm14 0h4v16h-4zM7 10q5-6 10 0v11H7zM12 7v14',
   cinema:'M3 9h18v12H3ZM3 9l-.8-4 17.7-3 .8 4L3 9Zm4.5-5 3.3 3.5m2-4.3 3.4 3.4M10 12.5l5 2.7-5 2.8Z',
   flower:'M12 6C7-2 3 6 7 9c-9-2-6 9 0 6-5 7 4 9 5 3 1 6 10 4 5-3 6 3 9-8 0-6 4-3 0-11-5-3ZM10 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z',
   waves:'M2 6q2.5 3 5 0t5 0 5 0 5 0M2 12q2.5 3 5 0t5 0 5 0 5 0M2 18q2.5 3 5 0t5 0 5 0 5 0',
   shop:'M4 11v10h16V11M4 3h16l2 6q-2 5-5 1-2 4-5 0-2.5 4-5 0-3 4-5-1ZM9 21v-6h6v6',
   bread:'M12 5C5 5 2 8 2 12c0 2 1 3 3 3v4h14v-4q3 0 3-3c0-4-3-7-10-7ZM8 6l2 4m3-5 2 4',
   leaf:'M4 20 16 8M6 18C3 6 10 4 21 3c-1 11-5 18-15 15ZM10 14v-4m3 1h3',
   sign:'M12 2v20M4 4h13l4 3-4 3H4ZM20 13H7l-4 3 4 3h13Z',
   cart:'M2 3h3l3.2 12h10l3-9H6m4 3 1 3m4-3-.6 3M8 19a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 0 0-2.8 0Zm8 0a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 0 0-2.8 0Z',
   coffee:'M3 8h14v6q0 4-4 4H7q-4 0-4-4ZM17 9h2a3 3 0 0 1 0 6h-2M2 21h17M7 5Q5 4 7 2m5 3q-2-1 0-3',
   food:'M2 11h20q-1 8-10 8T2 11ZM9 19v2h6v-2M4 11c0-6 16-6 16 0M12 7l7-5m-4 6 7-4',
   field:'M2 5h20v14H2zM12 5v14M2 9h3v6H2m20-6h-3v6h3M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z',
   gym:'M3 21V9q9-11 18 0v12ZM7 21v-8h10v8M3 10h18',
   tennis:'M9 15a5.6 7.2 38 1 0 8.8-11.1A5.6 7.2 38 1 0 9 15ZM9 15l-6 7m4-12-.3 7L14 16',
   pool:'M2 19q2 2 5 0t5 0 5 0 5 0M6 17V6a3 3 0 0 1 6 0M15 17V6a3 3 0 0 1 6 0M6 10h9m-9 4h9',
   sky:'M4 14a4.4 4.4 0 0 1 2-8 6 6 0 0 1 11 3h2a4 4 0 1 1 0 8H3M7 21h9',
   art:'M12 3a9 9 0 0 0 0 18q3 0 2-3t3-3q6 1 4-5T12 3ZM7 12h.6m1.4-4h.6m4.4-1h.6m2.4 4h.6',
   camera:'M3 7h4l2-3h6l2 3h4v13H3ZM8 13a4 4 0 1 0 8 0 4 4 0 0 0-8 0Z',
   layers:'m2 8 10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5',
   arrowUp:'m5 15 7-7 7 7',reveal:'m9 5 7 7-7 7',back:'m15 5-7 7 7 7',close:'M5 5l14 14M19 5 5 19',
   plus:'M4 12h16M12 4v16',minus:'M4 12h16',all:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3ZM9 3v15m6-12v15'
 };
export function mapIcon(code:string){return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${mapSigns[code]}"/></svg>`}
export const compass=`<svg viewBox="0 0 72 78" aria-hidden="true" class="north">
  <g stroke-width=".94"><circle cx="36" cy="42" r="25" stroke-opacity=".78"/><circle cx="36" cy="42" r="22.5" stroke-dasharray=".3 4.12"/>
  <path d="M36 12v60M6 42h60M15 21l42 42m0-42L15 63" stroke-opacity=".47"/>
  <path d="M36 13 41 37 63 42 41 46 36 70 31 46 9 42 31 37Z" fill="#423648"/>
  <path d="m36 13 5 24-5 5Zm27 29-22 4-5-4ZM36 70l-5-24 5-4ZM9 42l22-5 5 5Z" fill="currentColor" stroke="none"/>
  <path d="M36 13 31 37 36 42Z" fill="#ecad71" stroke="none"/>
  <circle cx="36" cy="42" r="3.6" fill="#ffdf94" stroke="#413246"/></g>
  <text x="36" y="9.6" font-family="Georgia,serif" stroke="none" text-anchor="middle" fill="currentColor" font-size="12">N</text></svg>`;
