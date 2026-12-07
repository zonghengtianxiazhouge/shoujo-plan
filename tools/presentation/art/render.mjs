// Run from repository root: node tools/presentation/art/render.mjs <hydrated life3d dir> <chromium executable>
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const [assets,executablePath]=process.argv.slice(2);if(!assets||!executablePath)throw Error('Expected unpacked life3d path and chromium command');
const {outputFiles:[js]}=await build({entryPoints:['tools/presentation/art/classroom-plates.ts'],bundle:true,platform:'browser',format:'iife',write:false});
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:810}});page.on('pageerror',console.error);
 await page.route('**/*',async route=>{const path=new URL(route.request().url()).pathname;console.log("ART",path);
 const table={'/classroom.glb':join(assets,'places/classroom.glb'),'/places.json':join(assets,'places.json')};
 if(path==='/')return route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><script src="/art.js"></script>'});
 if(path==='/art.js')return route.fulfill({contentType:'text/javascript',body:Buffer.from(js.contents)});
 if(!table[path])return route.abort();return route.fulfill({body:await readFile(table[path])});});
 await page.goto('http://127.0.0.1/',{waitUntil:'domcontentloaded',timeout:12000});const r=await page.evaluate(()=>window.produce());
 for(const [key,name] of [['background','backgrounds/after-school.webp'],['insert','cg/after-school-worksheet.webp']]){await mkdir('assets/game-content/'+name.split('/')[0],{recursive:true});await writeFile('assets/game-content/'+name,Buffer.from(r[key].split(',')[1],'base64'));}
}finally{await browser.close();}
