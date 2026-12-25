/** Use the shipped menu instead of reaching through a collapsed/hidden control.
 * Old HTML and the art inspection studio have the controls directly on screen. */
export async function withCameraControls(page,action){
  const button=page.locator("#scene-camera-toggle");
  const open=await button.count() && await button.getAttribute("aria-expanded")==="false";
  if(open)await button.click();
  try{return await action();}
  finally{if(open && await button.isVisible() && await button.getAttribute("aria-expanded")==="true")await button.click();}
}
export const chooseQuality=(page,quality)=>withCameraControls(page,()=>page.getByLabel("画质",{exact:true}).selectOption(quality));
export const chooseFrameRate=(page,rate)=>withCameraControls(page,()=>page.getByLabel("帧率",{exact:true}).selectOption(rate));
export const clickLens=(page,lens)=>withCameraControls(page,()=>page.locator('[data-lens="'+lens+'"]').click());
export const toggleFullscreen=(page)=>withCameraControls(page,()=>page.locator("#scene-zoom").click());
