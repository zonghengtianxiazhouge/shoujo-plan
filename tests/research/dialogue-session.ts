import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import type { officialTown } from "../../src/app/town-session.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN,interactionView } from "../../src/interaction/state.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import type { TaskPort } from "../../src/model/tasks.ts";

type Town = ReturnType<typeof officialTown>;
export function scene(town:Town){
  const engine=town.start(19);
  engine.advanceVirtual(60*60_000);
  function listen(id:string,input:string,respond:TaskPort["respond"]){
    const runner=new InteractionRunner(engine,town.options,{defaults:{...mockSettings,inputBudget:64_000}},
      {mock:{respond}},1,{contact:false,accepts:j=>j.owner===id});
    return {
      async run(){
        command(engine,BEGIN,{id,actor:"lead",input,choice:null});
        await runner.run();
        const s=interactionView(engine);
        return {turn:s.turns[id]!,job:s.jobs["v-"+id],memories:s.memories.lead!};
      },
      close:()=>runner.close()
    };
  }
  return {engine,listen,async say(...args:Parameters<typeof listen>){
    const call=listen(...args);
    try{return await call.run();}finally{call.close();}
  }};
}
