import {createReadStream} from "node:fs";
import {createInterface} from "node:readline";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {inventory} from "../resource-build.mjs";
import {validateManifest,createAssetHandler} from "../host-assets.cjs";

// Check the files that actually shipped, through the same manifest, path,
// length and integrity checks the desktop client performs on first use.
export async function checkClientAssets(root,manifest){
  const expected=await inventory(fileURLToPath(new URL("../../",import.meta.url)));
  const files=validateManifest(manifest),missing=[],unexpected=[],mismatched=[];
  const serve=createAssetHandler(null,root);
  for(const name of files.keys())if(!expected.has(name))unexpected.push(name);
  for(const [name,{kind}] of expected){
    if(!files.has(name)){missing.push(name);continue;}
    const url="shoujo://game/"+name.split("/").map(encodeURIComponent).join("/");
    const response=await serve(new Request(url,{method:"HEAD"}));
    if(response.status===404)missing.push(name);
    else if(!response.ok||manifest.files[name].kind!==kind)mismatched.push(name);
  }
  return {scope:"installed-client",assetCount:files.size,matching:files.size>0&&!(missing.length||unexpected.length||mismatched.length),missing,unexpected,mismatched};
}

// The maintained packer emits one non-executable base64 resource script per line.
// Compare bytes, not independent filenames or the (different by design) HTML/ASAR hashes.
export async function compareEmbedded(path,manifest){
  const want=new Map(Object.entries(manifest.files).filter(([n])=>n.startsWith("life3d/")));
  const seen=new Set(), mismatched=[], unexpected=[];
  const lines=createInterface({input:createReadStream(path),crlfDelay:Infinity});
  for await(const line of lines){
    const tag=/<script type="application\/octet-stream" id="life3d:([^"]+)">/g;
    let m;while((m=tag.exec(line))){
      const end=line.indexOf("</script>",tag.lastIndex);
      if(end<0)throw Error("Unrecognized multiline embedded asset: "+m[1]);
      const name="life3d/"+m[1],expected=want.get(name);if(!expected){unexpected.push(name);continue;}
      const bytes=Buffer.from(line.slice(tag.lastIndex,end),"base64");
      if(seen.has(name)||bytes.length!==expected.size||createHash("sha256").update(bytes).digest("hex")!==expected.sha256)mismatched.push(name);
      seen.add(name);tag.lastIndex=end+9;
    }
  }
  const missing=[...want.keys()].filter(k=>!seen.has(k));
  return {assetCount:seen.size,matching:seen.size>0&&!(missing.length||unexpected.length||mismatched.length),missing,unexpected,mismatched};
}
