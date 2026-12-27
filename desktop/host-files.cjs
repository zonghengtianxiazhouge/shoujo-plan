'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {readBoundedFile} = require('./host-read.cjs');
const LIMIT = 64*1024*1024;
const filters = [{name:'少女计划 JSON 文件',extensions:['json']}];
const formatError = () => Error('请选择有效的本地 JSON 文件（最大 64 MiB）');
function validateText(text) {
  if (typeof text !== 'string' || !text.length || text.length>LIMIT || Buffer.byteLength(text)>LIMIT) throw formatError();
  let data;
  try { data=JSON.parse(text); } catch { throw formatError(); }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw formatError();
}
function safeComponent(name) {
  return !!name && !/[/\\:<>"|?*\x00-\x1f]|[ .]$/.test(name) &&
    !/^(?:con|prn|aux|nul|(?:com|lpt)[\d¹²³])$/i.test(name.split('.',1)[0].trimEnd());
}
function safeDestination(file) {
  if(typeof file!=='string'||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.json')return false;
  // Require a drive-rooted path on Windows. Never resolve a device, network
  // share or ambiguous path against the process's current drive.
  const root=process.platform==='win32'?/^[a-z]:[\\/]/i:/^\//;
  const prefix=root.exec(file);
  return !!prefix && file.slice(prefix[0].length).split(/[\\/]/).every(safeComponent);
}
function suggestedName(name) {
  return typeof name === 'string' && name.length<=100 && safeComponent(name) &&
    !name.startsWith('.') && path.extname(name).toLowerCase() === '.json' ? name : '少女计划-手动导出.json';
}
// Nothing accepts a path from the renderer. Only the native chooser supplies one.
function createFileHost(dialog,getWindow) {
  let showing=false, selection, exporting;
  function choose(nativeDialog) {
    // Unblock the closing page, but keep the native picker exclusive until
    // Windows dismisses it. Never apply a late selection to a resumed game.
    const {promise,resolve}=Promise.withResolvers();
    selection=resolve;
    return Promise.race([nativeDialog.finally(()=>{selection=undefined;}),promise]);
  }
  async function exclusive(fn) {
    if (showing||selection) throw Error('请先完成当前文件选择');
    showing=true;
    try { return await fn(); } finally { showing=false; }
  }
  async function writeExport(data) {
    if (!data || typeof data!=='object' || Object.keys(data).some(k=>!['name','text'].includes(k))) throw formatError();
    validateText(data.text);
    const parent=getWindow();
    const {canceled,filePath}=await choose(dialog.showSaveDialog(parent,{title:'导出 JSON 文件',
      defaultPath:suggestedName(data.name),filters,properties:['showOverwriteConfirmation','dontAddToRecent']}));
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
  }
  return {
    cancelSelection(){selection?.({canceled:true});},
    // The chooser is exclusive, so at most one export can outlive its page.
    // Track it before awaiting the picker: close may race its confirmation.
    pendingExport(){return exporting;},
    exportJson(data) {
      if(exporting)return Promise.reject(Error('请先完成当前文件选择'));
      exporting=exclusive(()=>writeExport(data)).finally(()=>{exporting=undefined;});
      return exporting;
    },
    importJson() { return exclusive(async()=>{
      const parent=getWindow();
      const {canceled,filePaths}=await choose(dialog.showOpenDialog(parent,{title:'读取 JSON 文件',filters,
        properties:['openFile','dontAddToRecent']}));
      if (canceled || parent.isDestroyed()) return null;
      if (filePaths.length!==1 || !safeDestination(filePaths[0])) throw formatError();
      try {
        const text=new TextDecoder('utf-8',{fatal:true}).decode(await readBoundedFile(filePaths[0],LIMIT));
        validateText(text);
        return text;
      } catch { throw formatError(); }
    }); }
  };
}
module.exports = {createFileHost,suggestedName,safeDestination,validateText};
