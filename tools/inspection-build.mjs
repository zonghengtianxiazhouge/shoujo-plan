import {build} from "esbuild";
import {fileURLToPath} from "node:url";

// Only these inspection bundles embed bytes in HTML. The desktop build never
// imports this plugin, and the inspection adapter uses the actual key verifier.
const reader=fileURLToPath(new URL("./inspection-assets.ts",import.meta.url));
const embedded={
  name:"inspection-assets",
  setup(builder){
    builder.onResolve({filter:/\/adapters\/game-assets\.ts$/},args=>{
      if(args.importer!==reader)return {path:reader};
    });
  },
};
export const buildInspection=options=>build({...options,plugins:[embedded,...(options.plugins??[])]});
