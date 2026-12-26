// Shared by the HUD, notebook and historical observation prose.
export const activityLabels={
  "walk":"步行", "school-board":"查看通知", "team-project":"整理分工", "compare-roles":"核对分工",
  "lunch-seat":"一起过午休", "school-exam":"测验", "listen-rain":"听雨", "balcony-view":"看天色",
  "laundry":"晾衣服", "cups":"整理餐具", "drink-milk":"喝草莓牛奶", "eat-pudding":"吃布丁", "movie":"看电影",
  "rooftop":"在天台休息", "store-note":"收起便笺", "read-note":"取出便笺", "tutoring":"补课",
  "family-call":"打电话", "make-budget":"整理开支", "shop-display":"整理书架", "idle":"休息", "wait":"等候",
  "drink":"喝水", "sleep":"睡觉", "rest":"休息", "prepare":"预习", "morning-reading":"晨读",
  "morning-class":"上课", "afternoon-class":"上课", "warm-up":"热身", "cool-down":"跑后歇一歇",
  "field-stroll":"操场散步", "school-kit":"理课本", "run-notes":"记训练笔记", "phone-time":"看手机",
  "change-books":"换课本", "window-break":"去窗边透气", "shelf-break":"看书架", "sort-notes":"整理课本",
  "desk-rest":"课桌前小憩", "homework":"做作业", "library-study":"补笔记", "read":"读书", "library-read":"读书",
  "sketch":"绘画", "listen-music":"听音乐", "tidy":"收拾房间", "cook":"做饭", "cook-fresh":"做饭",
  "eat-home":"吃饭", "eat-lunch":"吃午饭", "eat-bento":"吃便当", "loaf":"购物", "eat-bread":"吃面包",
  "pantry":"购物", "staples":"购物", "fresh":"购物", "restock-soap":"购物", "buy-novel":"购物",
  "buy-bento":"购物", "buy-lunch":"购物", "milk":"购物", "pudding":"购物", "buy-ticket":"买电影票",
  "browse-books":"挑书", "buy-coffee":"点饮品", "sit-cafe":"喝饮品", "park-bench":"休息",
  "street-walk":"散步", "riverside":"散步", "park-run":"慢跑", "track":"跑步", "talk-old-friend":"交谈",
  "teacher-talk":"交谈", "shared-reading":"交流笔记",
} as const;

const privateActions=new Set(["wash","shower"]);
export const isPrivateAction=(id:string)=>privateActions.has(id);
export function shortActivity(id:string,fallback:string) {
  if(isPrivateAction(id))return "浴室门关着";
  return Object.hasOwn(activityLabels,id)?activityLabels[id as keyof typeof activityLabels]:fallback;
}
