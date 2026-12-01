import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {writeFile,mkdir} from "node:fs/promises";
import {gzipSync} from "node:zlib";
const dir=fileURLToPath(new URL(".",import.meta.url));
await mkdir(new URL("./out/",import.meta.url),{recursive:true});
for(const name of ["lean","xstate","ajv","jsonlogic","combo","ajv-runtime"]){
  const uses=(...names)=>names.includes(name);
  const csp="<meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'unsafe-inline'; connect-src 'none'\">";
  const src=`
    import {trial} from "./world.ts";
    import {simple,gate,shape,schema} from "./wire.ts";
    ${uses("xstate","combo")?'import {xstate} from "./xstate-flow.ts";':""}
    ${uses("jsonlogic","combo")?'import {jsonlogic} from "./logic-gate.ts";':""}
    ${uses("ajv","combo")?'import validate from "./validator.generated.cjs";':""}
    ${uses("ajv-runtime")?'import Ajv from "ajv";':""}
    const out=document.querySelector("pre");
    try {
      const r=trial(${uses("xstate","combo")?"xstate":"simple"},${uses("jsonlogic","combo")?"jsonlogic":"gate"},
           ${uses("ajv","combo")?"validate":uses("ajv-runtime")?"new Ajv({strict:true,ownProperties:true}).compile(schema)":"shape"});
      out.textContent=JSON.stringify(r,null,2);out.dataset.status="pass";
    } catch(e) {out.dataset.status="fail";out.textContent=String(e);}
  `;
  const b=await build({stdin:{contents:src,resolveDir:dir,loader:"ts"},bundle:true,write:false,format:"esm",platform:"browser",minify:true,metafile:true});
  const js=b.outputFiles[0].text;
  const html=(strict=true)=>'<meta charset="utf-8">'+(strict?csp:"")+'<title>P3 '+name+'</title><pre data-status="running"></pre><script type="module">'+js.replaceAll("</script","<\\/script")+"</script>";
  const full=html();
  await writeFile(new URL("./out/"+name+".html",import.meta.url),full);
  if(name==="ajv-runtime")await writeFile(new URL("./out/ajv-runtime-open.html",import.meta.url),html(false));
  const modules=Object.keys(b.metafile.inputs).filter(x=>x.includes("node_modules/")).length;
  console.log(JSON.stringify({name,bytes:Buffer.byteLength(full),gzip:gzipSync(full).length,modules}));
}
