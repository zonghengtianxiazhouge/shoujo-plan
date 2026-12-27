'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');

const steps = new Set(('main-enter pre-ready-registered host-modules-loaded lock-acquired lock-not-acquired second-instance '+
  'app-ready sessions-ready shell-present window-created load-requested load-finished paint-ready '+
  'window-show-requested window-shown preload-error main-frame-load-failed renderer-unresponsive '+
  'renderer-gone recovery-reopen window-closed before-quit quit startup-failed').split(' '));
const tags = new Set(('packaged dev paint load timeout activate clean-exit abnormal-exit killed crashed oom '+
  'launch-failed integrity-failure memory-eviction other preload pre-ready bootstrap lock ready '+
  'sessions menu shell window navigation visibility deadline recovery unknown').split(' '));
const nameRx = /^startup-\d{13}-[a-f0-9-]{36}\.jsonl$/;
const retain = 24, limit = 64;

function startupJournal(getUserData,{tempRoot=os.tmpdir(),stderr=process.stderr}={}) {
  const id = randomUUID(), started = Date.now(), name = 'startup-'+started+'-'+id+'.jsonl';
  let file, lines=0;
  let userData;
  try { userData=getUserData(); } catch { /* pre-ready app paths may be unavailable */ }
  const roots = [typeof userData==='string'&&path.isAbsolute(userData)?path.join(userData,'startup-logs'):null,
    typeof tempRoot==='string'&&path.isAbsolute(tempRoot)?path.join(tempRoot,'ShoujoStartup'):null].filter(Boolean);
  for (const dir of roots) {
    try {
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const next=path.join(dir,name);
      fs.closeSync(fs.openSync(next,'wx',0o600));file=next;
      const old=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&nameRx.test(e.name))
        .map(e=>e.name).sort().reverse().slice(retain);
      for (const stale of old) if(stale!==name) try { fs.unlinkSync(path.join(dir,stale)); } catch {}
      break;
    } catch { if(file)break; }
  }
  return {
    id,name,
    write(step,tag,value) {
      if (!steps.has(step)||lines>=limit) return;
      lines++;
      const line=JSON.stringify({v:1,id,at:new Date().toISOString(),ms:Math.max(0,Date.now()-started),step,
        ...(tags.has(tag)?{tag}:{}), ...(Number.isInteger(value)&&value>=-0x80000000&&value<=0xffffffff?{code:value}:{})})+'\n';
      if (file) try { fs.appendFileSync(file,line,{encoding:'utf8',mode:0o600});return; } catch {}
      try { stderr.write(line); } catch {}
    }
  };
}

const fatalStages = new Map([
  ['pre-ready','G0-S01'],['bootstrap','G0-S02'],['lock','G0-S03'],['ready','G0-S04'],['sessions','G0-S05'],
  ['menu','G0-S06'],['shell','G0-S07'],['window','G0-S08'],['preload','G0-S09'],['navigation','G0-S10'],
  ['visibility','G0-S11'],['deadline','G0-S12'],['recovery','G0-S13']
]);
function startupNotice(stage, journal) {
  const code=fatalStages.get(stage)??'G0-S00';
  const explanation=stage==='shell'?'无法读取游戏界面文件。请完整解压游戏 ZIP 后再打开少女计划.exe。':
    stage==='deadline'?'游戏界面长时间没有完成加载。可以退出后重开。':
    '桌面启动未完成。请退出后重开，或重新完整解压游戏 ZIP。';
  return {title:'少女计划无法启动',text:explanation+'\n\n诊断代码：'+code+'\n会话：'+journal.id+
    '\n启动日志文件：'+journal.name+'\n可在程序数据目录的 startup-logs 或系统临时目录的 ShoujoStartup 查找。手动存档未被修改。'};
}
module.exports={startupJournal,startupNotice};
