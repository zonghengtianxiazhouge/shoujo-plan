// Diagnostic for an ALREADY LAUNCHED isolated Windows QA page. Does not click,
// grant provider consent, choose files or read any address, model, key or file.
// Can run before the native probe and in its catch block to distinguish page
// idle/rejection from a pending host dialog that the OS automation didn't find.
export async function desktopRendererEvidence(page,{probeIpc=false,timeoutMs=3000}={}) {
  let timer;
  const read=page.evaluate(async verify=>{
    const bridge=window.shoujoDesktop;
    const actions=["modelRequest","cancelModel","exportJson","importJson","onPrepareClose","onCloseCancelled"];
    const controls=["load-file","save-file","ordinary-fetch-models","ordinary-connect"];
    function state(id) {
      const button=document.getElementById(id);
      if(!button)return {present:false};
      const presented=button.id==="load-file"&&button.type==="file"?button.closest("label")??button:button;
      return {present:true,tag:button.tagName,type:button.type,clickBound:typeof button.onclick==="function",
        disabled:button.matches(":disabled"),visible:!!presented.getClientRects().length&&getComputedStyle(presented).visibility!=="hidden",
        inert:!!button.closest("[inert]")};
    }
    function status(node) {
      // Only classify known UI states. Never return raw provider/IPC/error text.
      const value=document.getElementById(node)?.textContent?.trim()??"";
      if(!value)return "empty";
      for(const [kind,pattern] of [
        ["loading-save",/^正在读取存档/],["cancelled",/^已取消/],["saved",/^已导出这一刻的存档/],["loaded",/^读档成功/],
        ["file-failed",/^未能打开文件|^未能读取文件|^文件未能写入/],["listing",/^正在读取模型列表/],
        ["list-received",/^找到 \d+ 个模型/],["verifying",/^正在验证模型服务/],["connected",/^(?:真实)?模型已连接/],
        ["desktop-model-error",/^无法连接桌面模型服务|^模型网络失败或超时/],["model-cancelled",/^模型请求已取消或超时/],
        ["http-error",/^服务 HTTP \d+|^模型 HTTP \d+/],["manual-model-id",/^也可以直接填写模型 ID/],
        ["busy",/^请等当前操作/]
      ]) if(pattern.test(value)) return kind;
      return "other";
    }
    const evidence={
      urlKind:location.protocol==="shoujo:"&&location.host==="game"&&location.pathname==="/index.html"?"desktop-game":"other",
      meter:new URLSearchParams(location.search).has("meter"),secure:isSecureContext,uuid:typeof crypto.randomUUID==="function",
      bridge:{version:bridge?.version===1?1:null,methods:actions.filter(k=>typeof bridge?.[k]==="function")},
      controls:Object.fromEntries(controls.map(id=>[id,state(id)])),
      settings:status("settings-note"),listing:status("ordinary-model-list-note"),connection:status("ordinary-status"),
      pendingCallsByControls:controls.some(id=>document.getElementById(id)?.matches(":disabled")),
      // Cancels a random ID never sent to modelRequest: no network, prompts or changes.
      ipc:verify?"unavailable":"not-probed"
    };
    if(verify && evidence.urlKind==="desktop-game" && evidence.bridge.version===1 && evidence.uuid && typeof bridge?.cancelModel==="function"){
      try {await bridge.cancelModel("g0-probe-"+crypto.randomUUID());evidence.ipc="accepted";}
      catch{evidence.ipc="rejected";}
    }
    return evidence;
  },probeIpc);
  try{
    return await Promise.race([read,new Promise(resolve=>{timer=setTimeout(()=>resolve({diagnostic:"renderer-timeout"}),timeoutMs);})]);
  }catch{return {diagnostic:"renderer-unavailable"};}
  finally{clearTimeout(timer);}
}
