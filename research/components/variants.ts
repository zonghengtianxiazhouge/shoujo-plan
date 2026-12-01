import {simple,gate,shape,schema} from "./wire.ts";
import {xstate,jsonlogic} from "./adapters.ts";
import validate from "./validator.generated.cjs";
export const options={
  lean:{factory:simple,guard:gate,check:shape},
  xstate:{factory:xstate,guard:gate,check:shape},
  ajv:{factory:simple,guard:gate,check:validate},
  jsonlogic:{factory:simple,guard:jsonlogic,check:shape},
  combo:{factory:xstate,guard:jsonlogic,check:validate},
};
export {schema};
