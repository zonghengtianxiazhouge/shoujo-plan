'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const LIMIT = 64*1024*1024;
const filters = [{name:'少女计划 JSON 文件',extensions:['json']}];
const formatError = () => Error('请选择有效的本地 JSON 文件（最大 64 MiB）');
function validateText(text) {
  if (typeof text !== 'string' || !text.length || text.length>LIMIT || Buffer.byteLength(text)>LIMIT) throw formatError();
  let data;
  try { data=JSON.parse(text); } catch { throw formatError(); }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw formatError();
}
function safeDestination(file) {
  return typeof file === 'string' && path.isAbsolute(file) && !/^(?:\\\\|\/\/)/.test(file) &&
    path.extname(file).toLowerCase()==='.json' && !/[:<>"|?*\x00-\x1f]/.test(path.basename(file)) &&
    !/^(con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(path.basename(file));
}
function suggestedName(name) {
  return typeof name === 'string' && name.length<=100 && !/[/\\:<>"|?*\x00-\x1f]/.test(name) &&
    !name.startsWith('.') && path.extname(name).toLowerCase() === '.json' &&
    !/^(con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name) ? name : '少女计划-手动导出.json';
}
// Nothing accepts a path from the renderer. Only the native chooser supplies one.
function createFileHost(dialog,getWindow) {
  let showing=false;
  async function exclusive(fn) {
    if (showing) throw Error('请先完成当前文件选择');
    showing=true;
    try { return await fn(); } finally { showing=false; }
  }
  return {
    exportJson(data) { return exclusive(async()=>{
      if (!data || typeof data!=='object' || Object.keys(data).some(k=>!['name','text'].includes(k))) throw formatError();
      validateText(data.text);
      const parent=getWindow();
      const {canceled,filePath}=await dialog.showSaveDialog(parent,{title:'导出 JSON 文件',
        defaultPath:suggestedName(data.name),filters,properties:['showOverwriteConfirmation','dontAddToRecent']});
      if (canceled || parent.isDestroyed()) return false;
      if (!safeDestination(filePath)) throw formatError();
      // A partial disk write must never destroy a player's previous save.
      const tmp=path.join(path.dirname(filePath),'.shoujo-'+randomUUID()+'.tmp');
      let owned=false;
      try {
        const handle=await fs.open(tmp,'wx',0o600); owned=true;
        try { await handle.writeFile(data.text,'utf8'); await handle.sync(); } finally { await handle.close(); }
        await fs.rename(tmp,filePath);
        owned=false;
        return true;
      } catch { throw Error('未能写入所选文件；原文件未被替换'); }
      finally { if (owned) await fs.unlink(tmp).catch(()=>{}); }
    }); },
    importJson() { return exclusive(async()=>{
      const parent=getWindow();
      const {canceled,filePaths}=await dialog.showOpenDialog(parent,{title:'读取 JSON 文件',filters,
        properties:['openFile','dontAddToRecent']});
      if (canceled || parent.isDestroyed()) return null;
      if (filePaths.length!==1 || !safeDestination(filePaths[0])) throw formatError();
      try {
        const file=await fs.open(filePaths[0],'r');
        try {
          const st=await file.stat();
          if (!st.isFile() || !st.size || st.size>LIMIT) throw formatError();
          const buf=Buffer.alloc(st.size);
          let n=0;
          while(n<buf.length) {
            const {bytesRead}=await file.read(buf,n,buf.length-n,n);
            if (!bytesRead) throw formatError();
            n+=bytesRead;
          }
          if ((await file.stat()).size!==n) throw formatError();
          const text=new TextDecoder('utf-8',{fatal:true}).decode(buf);
          validateText(text);
          return text;
        } finally {await file.close();}
      } catch { throw formatError(); }
    }); }
  };
}
module.exports = {createFileHost,suggestedName,safeDestination,validateText};
