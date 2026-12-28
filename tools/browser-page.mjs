import { readFile } from "node:fs/promises";
import { buildInspection } from "./inspection-build.mjs";
import { albumMedia } from "../src/presentation/album-media.ts";
import { playerCSS } from "./player-theme.mjs";

export const browserOptions = {
  define:{__SHOUJO_MODEL_DEBUG__:String(process.env.SHOUJO_HIDE_MODEL_DIAGNOSTICS!=="1")},
  loader: { ".html": "text" },
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
  charset: "utf8",
};

async function illustrations(){
  // Store large illustrations outside the stylesheet. The diary can start an
  // asynchronous image load before the player opens the first handwritten page.
  const images=Object.values(albumMedia).map(key=>[key,"assets/game-content/"+key.slice(8)]);
  images.push(["diary-mio.png","src/player/diary-mio.png"]);
  return (await Promise.all(images.map(async ([key,path])=>{
    const data=await readFile(path);
    if(data.toString("ascii",1,4)!=="PNG")throw Error(path+' 缺少完整的 PNG，请检查源文件及 Git LFS 内容。');
    return '<script type="application/octet-stream" id="content:'+key+'">'+data.toString("base64")+'</script>';
  }))).join("");
}

// Shared rendering only. The game build supplies the 3D entry; UI tests mount
// the player component independently with no packaged or public entry point.
export async function browserPage(entry,template,{webgl=false,atlas=""}={}){
  const {outputFiles:[bundle]}=await buildInspection({...browserOptions,...entry});
  let shell=await readFile(new URL(template,import.meta.url),"utf8");
  if(template==="../src/player/index.html"){
    const [images,style]=await Promise.all([illustrations(),playerCSS(webgl,true)]);
    shell=shell.replace("/* INLINE_STYLE */",()=>style).replace("</head>",()=>images+atlas+"</head>");
  }
  if(webgl){
    // Only the WebGL edition decodes embedded GLB textures via Blob URLs.
    shell=shell.replace("img-src data:", "img-src 'self' blob: data:; media-src blob:").replace("connect-src 'self'", "connect-src blob: 'self'");
  }
  return shell.replace("<!-- INLINE_SCRIPT -->", () => bundle.text.replace(/<\/script/gi, "<\\/script"));
}
