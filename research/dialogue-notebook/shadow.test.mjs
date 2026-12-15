import test from 'node:test';
import assert from 'node:assert/strict';
import {shadowQueue} from './shadow.mjs';

test('跨轮承接、无变化、坏引文与后续恢复；不覆盖已送达对白',async()=>{
 const book={turns:[]};
 const e=(turn,who,quote)=>({turn,who,quote});
 const first=e(1,'澪','放学以后呢？'),accept=e(15,'玩家','行。');
 const run=shadowQueue(book,()=>{},()=>false,async r=>{
  const p=JSON.parse(r.prompt),n=p.current,ref=e(n,'澪','嗯。');
  assert.equal(r.jsonObject,true);
  const why='记录当轮变化';let refs=[ref],changes=[];
  if(n===1){
   refs=[e(1,'玩家','明天去图书馆吗？'),first];
   changes=[{id:'new',status:'待商量',terms:'明天放学后去图书馆，等玩家答复',why,evidence:refs}];
  }else if(n===15){
   assert.equal(p.items[0].id,'T1-1');assert.ok(p.lines.some(l=>l.turn===1));refs=[first,accept];
   changes=[{id:'T1-1',status:'已说定',terms:'明天放学后去图书馆',why,evidence:refs}];
  }else if(n===16)refs=[e(n,'玩家','没说过的原话')];
  else if(n===17){assert.deepEqual(p.previousFailures,[16]);assert.equal(p.items[0].status,'已说定')}
  for(const c of changes){c.core={what:'看书',where:'学校图书馆',start:null,conditions:[]};c.details=['书名未定'];}
  assert.equal(p.lines.at(-1).游戏时间,'2026-12-06 19:00');return {text:JSON.stringify({why,evidence:refs,changes})};
 });
 for(let n=1;n<=17;n++)book.turns.push({number:n,gameTime:Date.UTC(2026,11,6,19),input:n===1?'明天去图书馆吗？':n===15?'行。':'你好',reply:n===1?'放学以后呢？':'嗯。',status:'delivered',judgment:{status:'queued'}});
 for(const t of book.turns){run.kick();await run.waitForSlot();assert.equal(t.status,'delivered')}
 assert.equal(book.turns[14].judgment.result.changes[0].status,'已说定');
 assert.deepEqual(book.turns[14].judgment.result.changes[0].details,['书名未定']);assert.equal(book.turns[14].judgment.result.changes[0].core.start,null);
 assert.equal(book.turns[15].judgment.status,'failed');assert.match(book.turns[15].judgment.error,/引文/);
 assert.equal(book.turns[16].judgment.status,'done');
});
