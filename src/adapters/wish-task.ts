import type { ModelResponse } from "../model/port.ts";
import type { WishModel } from "../divine/wishes.ts";

// The host binds an independently configured provider/model profile to this task.
// Transport credentials stay inside the host. No fallback to ordinary/P4 model budgets.
export type WishDispatch = (task: { task: "divine.wish"; profile: string; prompt: string },
  signal?: AbortSignal) => Promise<ModelResponse>;
export function bindWishTask(profile: string, dispatch: WishDispatch): WishModel {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,95}$/.test(profile)) throw new Error("缺少独立许愿模型配置");
  return { respond: ({ prompt }, signal) => dispatch({ task: "divine.wish", profile, prompt }, signal) };
}
