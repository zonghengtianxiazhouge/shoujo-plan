'use strict';
const fs=require('node:fs/promises');

// Keep the size check, short reads and final check on the same open file.
// A missing file is distinct from a malformed/truncated file for the vault.
async function readBoundedFile(file,limit) {
  const handle=await fs.open(file,'r');
  try {
    const stat=await handle.stat();
    if(!stat.isFile()||!stat.size||stat.size>limit)throw Error('文件大小无效');
    const data=Buffer.alloc(stat.size);
    let n=0;
    while(n<data.length){
      const {bytesRead}=await handle.read(data,n,data.length-n,n);
      if(!bytesRead)throw Error('文件不完整');
      n+=bytesRead;
    }
    if((await handle.stat()).size!==n)throw Error('读取期间文件已改变');
    return data;
  } finally {await handle.close();}
}
module.exports={readBoundedFile};
