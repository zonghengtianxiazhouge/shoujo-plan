'use strict';
// Dispatch only before the normal world's single-instance lock, profile and IPC exist.
// A plain launch retains the existing entry and every existing save/clock rule.
const fs=require('node:fs'), path=require('node:path');
if(!['--g1-author-preview','--g1-story-demo','--g1-story-fixture-2'].some(flag=>process.argv.includes(flag)))require('./main.cjs');
else if(fs.existsSync(path.join(__dirname,'g1-author','package.json')))require('./g1-author/main.cjs');
else {
  const {app,dialog}=require('electron');
  app.whenReady().then(()=>{dialog.showErrorBox('没有安装剧情演出预览','当前版本不含本地作者资源包；普通游戏和存档没有改变。');app.exit(1);});
}
