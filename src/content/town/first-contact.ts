// The new 3D timeline starts here. Old timelines retain their own start, even after 18:45.
export const firstEvening=Date.UTC(2026,11,6,18,45);
export const meetingPrompt=`只在最终回应的 JSON 末尾另填一个 "next" 字段（翻书时不填），只标你说完这句话此刻的意愿，不写解释：
"listen" 暂时不急着赶他走，愿意听他接着往下说；"end" 现在不想再听，想让他停下或别再来；"unsure" 还有疑点没问明白，或还没拿定主意。`;
export const openingMood={
  feeling: "发闷",
  about: "刚才瞄到班群里大家分组又自然把自己漏掉了，顺手瞥见和千夏停在一周前的消息，把手机反扣在了桌上。",
  intensity: "medium",
} as const;
