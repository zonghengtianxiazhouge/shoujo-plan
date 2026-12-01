import type { VisiblePerson } from "../../observation/types.ts";

// The pen crosses the front edge of the desk: draw this layer above the writing surface.
export function writingHand(p:VisiblePerson) {
  const cuff=p.appearance==="girl"?"#54aaa8":"#c88d77";
  return `<g transform="translate(0 5)"><g class="writing"><path d="M12-47q6-1 7 8l8 4-2 6-13-5-4-8" fill="#fff4df" stroke="#a49a91"/>
    <path d="m23-36 5 2-2 6-5-2z" fill="${cuff}"/><path d="m32-39-11 20" stroke="#705d52" stroke-width="2.1"/>
    <path d="m22.5-22-1.5 3" stroke="#d7ac78" stroke-width="1.7"/><ellipse cx="27" cy="-31" rx="4.1" ry="3.2" fill="#ffe2ca"/></g></g>`;
}

// Original interchangeable paper-doll prototype. The feet are the registration point.
// Body, head, eyes and hands are independent layers; CSS only animates this drawing.
export function character(person: VisiblePerson): string {
  const girl = person.appearance === "girl", clerk = person.appearance === "clerk";
  const hair = girl ? "#384458" : clerk ? "#68626a" : "#9b7065";
  const shine = girl ? "#65758a" : "#be9481", dark = girl ? "#293748" : "#744f50";
  const accent = girl ? "#54aaa8" : clerk ? "#a98463" : "#c88d77";
  const iris = girl ? "#588183" : "#9a7265", skin = "#ffe2ca", outline = "#8a726c";
  const { pose } = person;
  const seated = ["write","read","sit","eat"].includes(pose), asleep = pose === "sleep";
  const eye = (x: number) => asleep ? `<path d="M${x-4}-68q4 3 8 0" fill="none" stroke="${dark}" stroke-width="1.7"/>` :
    `<g transform="translate(${x} -68)"><g class="eye"><path d="M-5 0q0-8 8-6 3 1 2 6-1 5-5 5-4 0-5-5" fill="#fff6ed"/><ellipse cy="-.5" rx="3.6" ry="5.1" fill="${iris}"/><ellipse cy="-2" rx="2" ry="3.4" fill="${dark}"/><circle cx="-1.5" cy="-3.5" r="1.5" fill="#fff"/><circle cx="1.5" cy="2" r=".85" fill="#f9ffff"/><path d="M-5.5-1q.4-7 7-6l3 1 1.7-1.1-1.4 2.6q-6-3-10 4" fill="${dark}"/></g></g>`;
  const head = `<g class="head"><path d="M-22-58q-7-13-3-28 4-17 21-19 21-3 29 13 10 16 0 37l-4-8-2 10-6-8-21-1-5 7-1-7-5 6" fill="${dark}"/>
    ${girl ? `<path d="M-20-71q-8 1-7 13 1 7-7 14 13 0 14-9 5-5 3-13" fill="${hair}"/><path d="m-28-54 7 2-2 3-6-2z" fill="${accent}"/>` : ""}
    <path d="M-21-80q0-14 20-15 23-1 24 18l-2 11q-2 12-17 16-12 1-21-9-6-8-4-21" fill="${skin}" stroke="${outline}" stroke-width=".8"/>
    <ellipse cx="-19" cy="-67" rx="3.5" ry="5" fill="#f6cdb5"/>
    ${eye(-7)}${eye(11)}<path d="M2-61q2 1.8 4-.4" fill="none" stroke="#b47d73" stroke-width="1.1" stroke-linecap="round"/>
    <g stroke="#e8a89d" stroke-width="1" opacity=".78"><path d="m-14-63 1.7-2m2 2 1.5-1.9m22 .5 1.6-1.8m1.5 1.6 1.4-1.8"/></g>
    <path d="M-23-65q-5-9-2-22 3-17 19-19 22-4 31 13 4 7 1 20-2-8-7-13-1 6 3 12-11-3-13-15 0 9-7 14 1-5-1-8-1 5-12 10l3-7q-8 5-8 14l-3-3-1 7z" fill="${hair}"/>
    <path d="M-21-87q5-15 20-15 10 0 17 6-13-4-20-1-9 2-17 10" fill="${shine}" opacity=".74"/>
    <path d="M-13-96q9-6 15-4m4 1 5 1" fill="none" stroke="#e1e3de" stroke-opacity=".52" stroke-width="1.2" stroke-linecap="round"/>
    ${girl ? `<path d="M-5-103q-6-8-2-12 4 4 5 10 2-7 8-9-1 8-8 12" fill="${hair}"/><g transform="translate(15 -86) rotate(18)"><path d="m-4 0 3-2 2-4 2 4 3 1-3 2-1 3-2-3z" fill="#f4d79d"/><path d="m3 4 6-4m-5 7 6-4" stroke="#9fd5ce" stroke-width="2.2" stroke-linecap="round"/></g>` : ""}
    </g>`;
  const feet = `<g class="feet"><g class="leg-a"><path d="m-12-25 9 1-1 16-6 1z" fill="#f3d4bf"/><path d="m-11-16 8 1-1 9-6 1z" fill="#f8f4e8"/><path d="M-10-7q4 1 7-1l4 4q1 4-8 4l-5-1z" fill="${dark}"/></g><g class="leg-b"><path d="m3-24 9 1-1 16-6 1z" fill="#f5d6bf"/><path d="m4-15 8 1-1 8-6 1z" fill="#f8f4e8"/><path d="m5-7 6-.7 6 3.7q2 4-7 4l-6-1z" fill="${dark}"/></g></g>`;
  const body = `<path d="m-13-32 22-2 7 12q-13 5-32 1z" fill="${dark}"/><path d="m-11-30-2 8m9-9-1 10m8-12 2 11m4-12 4 10" stroke="${shine}" stroke-width="1.3"/>
    <path d="M-8-53q7-3 15 0l7 5 1 19q-13 6-29 1l2-20z" fill="#f7f0de" stroke="#aa9f94" stroke-width="1"/>
    <path d="m-9-52 5-2 6 6 6-6 4 2-8 11z" fill="${dark}"/><path d="m-7-51 9 8 8-8" fill="none" stroke="#a8c6c5" stroke-width="1.2"/>
    <path d="m0-45 3-1 2 3-2 3 4 5-5-1-3-5-4 3 1-5z" fill="${accent}"/><path d="m7-31 6-1m-24 3 7 1" stroke="#d8ccbb" stroke-width="1.2"/>`;
  const sleeves = `<path d="M-12-48q-5 0-6 8l-1 6q1 5 7 3l5-11" fill="#ece6d6" stroke="#a49a91" stroke-width="1"/><ellipse cx="-15" cy="-31" rx="3.8" ry="3.5" fill="${skin}"/>`;
  let hand = `<path d="M12-49q5 0 6 7l2 8-7 2-5-11" fill="#faf2df" stroke="#a49a91" stroke-width="1"/><circle cx="17" cy="-31" r="3.8" fill="${skin}"/>`;
  if (pose === "write") hand = "";
  if (pose === "read" || pose === "eat") hand = pose === "read" ?
    `<g class="held-book"><path d="m-12-45 13 3 14-5 1 16-15 5-13-5z" fill="#597e83" stroke="#456773"/><path d="m-11-46 12 3 13-4v2L1-40l-12-4z" fill="#f5e5c5"/><path d="M1-41v14" stroke="#a2c9bf" stroke-width="1.6"/><ellipse cx="-11" cy="-34" rx="3.3" ry="3" fill="${skin}"/><ellipse cx="15" cy="-36" rx="3.8" ry="3" fill="${skin}"/></g>` :
    `<path d="M-9-34q10 4 20-2-1 12-13 10z" fill="#83afb0"/><path d="m11-32 9-12m-7 13 10-12" stroke="#93755e" stroke-width="1.2"/><ellipse cx="13" cy="-34" rx="4" ry="3" fill="${skin}"/>`;
  if (pose === "drink") hand = '<g class="cup"><path d="m7-51 12-1-1 13-10 .5z" fill="#8cbfc1"/><path d="M18-49q9-1 4 6l-4 2" stroke="#8cbfc1" stroke-width="2.5" fill="none"/><ellipse cx="19" cy="-41" rx="3.8" ry="3" fill="#ffe2ca"/></g>';
  const reading=pose==="read";
  const folded='<path d="M-9-9q-13 1-9 6t15 2l7-1q11 4 15-1t-10-7" fill="#425266"/><path d="m-7-4 8 2 4 3-10-1zm12 0 5-2 4 1-5 3z" fill="#f4ecdb"/>';
  const drawn=(reading?folded:feet)+`<g transform="translate(0 ${reading ? 18 : seated ? 5 : 0})"><g class="breath">${body}${sleeves}${head}${hand}</g></g>`;
  return `<g class="puppet pose-${pose}" data-appearance="${person.appearance}">${asleep ? `<g transform="translate(40 -23) rotate(-77) scale(.87)">${drawn}</g>` : drawn}
    ${person.speaking ? '<g transform="translate(22 -113)"><path fill="#fffefa" stroke="#84acb3" d="M0 1q0-3 3-3h16q3 0 3 3v8q0 3-3 3H8l-5 4v-4q-3 0-3-3z"/><path d="M6 5h.3m4.6 0h.3m4.6 0h.3" stroke="#468a99" stroke-width="2" stroke-linecap="round"/></g>' : ""}</g>`;
}
