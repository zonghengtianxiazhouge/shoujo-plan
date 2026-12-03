export const metricNames:Record<string,string>={
  satiety:"饱腹感",water:"水分",energy:"精力",conditioning:"体质",knowledge:"学业水平",cleanliness:"整洁",
  order:"房间整洁度",hope:"希望",
  ease:"安心",joy:"愉快",trust:"信任倾向",hobby:"好奇",comfort:"舒适",hunger:"进食",thirst:"补水",rest:"休息",
};

export const internalMetrics:ReadonlySet<string>=new Set(["study_credit","fitness_credit","reading_credit"]);
export function playerMetric(key:string):string|undefined {
  return Object.hasOwn(metricNames,key) && !internalMetrics.has(key) ? metricNames[key] : undefined;
}
