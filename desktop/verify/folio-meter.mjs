// Self-contained Playwright callbacks sharing tap()'s two timestamp streams.
// Page-turn gaps are defined by submission, even when its fence is pending.
export function beginFolio(){
  window.g0Bench.buffer={submissions:[],completions:[]};
  const m=window.folioMeter={ticks:[],clicks:[]};
  function frame(){m.ticks.push(performance.now());m.id=requestAnimationFrame(frame);}
  document.addEventListener("click",e=>{if(e.isTrusted)m.clicks.push(e.timeStamp);},true);
  m.id=requestAnimationFrame(frame);
}

export function endFolio(){
  const {id,ticks,clicks}=window.folioMeter;
  cancelAnimationFrame(id);
  const {buffer,hidden,lost,last}=window.g0Bench;
  window.g0Bench.buffer=null;
  if(hidden||lost||!last.paused||document.querySelector("#player").dataset.page!=="observe")throw Error("Invalid run");
  return {ticks,clicks,draws:buffer.submissions,until:performance.now()};
}
