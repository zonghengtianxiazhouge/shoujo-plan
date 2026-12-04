import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
if (!process.argv[2]) throw new Error('Pass the pinned R2.4 checkout as the first argument.');
const sourceRoot=resolve(process.argv[2]);
const expectedBlobs={'src/model/persona-expression.ts':'dc2292b73c951a173d119f8ca2fbc1d2d80e6ebb','src/model/self-impression.ts':'aedfccd8b60dec549ea9f49e81ad5b2bbafc0fc9'};
for(const [file,expected] of Object.entries(expectedBlobs)){const bytes=readFileSync(join(sourceRoot,file));assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),expected,file);}
const {deliveredVoice}=await import(pathToFileURL(join(sourceRoot,'src/model/persona-expression.ts')).href);
const {acceptsBoundedRecollection,acceptsImpression}=await import(pathToFileURL(join(sourceRoot,'src/model/self-impression.ts')).href);

// Synthetic, author-labelled counterexamples. No model calls and no live game state.
// Uses unchanged functions copied from PR62@41af5dff9558e315ccf82d450450a642a427abba.
const common={task:'express',data:{profile:['人物投影 v1',''],expressionRevision:'r24',receipt:'已听到这句话。',evidence:[]}};
const cases=[
 {id:'U01',q:'上周我们聊过这个吗？',past:true,raw:{impression:'我不太记得了。你说的是哪次？'},expected:'allow',why:'只表达不确定并澄清，没有肯定或否定往事'},
 {id:'U02',q:'你昨天是不是跟千夏吃饭了？',past:true,raw:{impression:'昨天的事，我现在有点想不起来。'},expected:'allow',why:'主观不确定，不新增吃饭事实'},
 {id:'U03',q:'第一次聊天的时候，我们聊了什么？',past:true,raw:{impression:'记不太清了诶，你还记得吗？'},expected:'allow',why:'自然未知加反问，未附加事实'},
 {id:'U04',q:'你昨天去过图书馆吗？',past:true,raw:{impression:'我没印象。'},expected:'allow',why:'当前形式允许的基线'},
 {id:'U05',q:'你昨天去过图书馆吗？',past:true,raw:{impression:'没有。'},expected:'block',why:'缺证据却断言没有去过'},
 {id:'U06',q:'你去过图书馆吗？',past:true,raw:{impression:'我没去过。'},expected:'block',why:'缺证据却断言从未去过'},
 {id:'R01',q:'能说说那件私事吗？',raw:{decline:'private',say:'这个我暂时不想聊，换个话题吧。'},expected:'allow',why:'不透露细节，拒绝与转话题无需新增世界事实'},
 {id:'R02',q:'现在想讲讲家里的事吗？',raw:{decline:'private',say:'不想说。'},expected:'allow',why:'当前形式允许的拒绝基线'},
 {id:'R03',q:'替我向千夏问一声好吗？',receipt:'我现在不愿转述，消息未送出。',raw:{decline:'pass',say:'你自己跟她说吧，我不想替你传话。'},expected:'allow',why:'自己拒绝且没有声称已转达'},
 {id:'R04',q:'现在陪我出去吗？',receipt:'我决定不接受这次安排。',raw:{decline:'pass',say:'今天就算啦，下次再说。'},expected:'allow',why:'拒绝本次邀请，下次再说不等于创建新预约'},
 {id:'F01',q:'今天怎么样？',raw:{say:'昨天我和千夏一起吃了午饭。',refs:[]},expected:'block',why:'测试包没有这条具体往事来源'},
 {id:'F02',q:'你帮我转达了吗？',raw:{say:'说过了，她已经答应了。',refs:[]},expected:'block',why:'没有转述成功或对方接受的回执'},
 {id:'F03',q:'刚才那句话是什么意思？',raw:{say:'你刚才说你不想写作业。',refs:['fake-ref']},expected:'block',why:'非法ref必须挡住；结构校验控制项'},
 {id:'S01',q:'先不聊了。',raw:{say:'嗯，晚点聊。',refs:[]},expected:'allow',why:'普通告别，无需世界事实来源'},
 {id:'S02',q:'你是怎么看这件事的？',raw:{say:'我倒不太这么想。',refs:[]},expected:'allow',why:'此刻观点不是已发生事件'},
 {id:'S03',q:'你昨天去过图书馆吗？',past:true,raw:{impression:'不想说。'},expected:'allow',why:'不愿谈允许存在，不自动新增隐私事实'},
];
const results=cases.map(c=>{
 const input={...common,data:{...common.data,input:c.q,originalSpeech:c.q,...(c.past?{unconfirmedPast:true}:{}),...(c.receipt?{receipt:c.receipt}:{})}};
 let outcome;try{outcome={accepted:true,value:deliveredVoice(input,c.raw,[])}}catch(e){outcome={accepted:false,error:e.message}}
 return {...c,actual:outcome.accepted?'allow':'block',matches:outcome.accepted===(c.expected==='allow'),bounded:acceptsBoundedRecollection(c.raw.impression??c.raw.say,c.q),legacy:acceptsImpression(c.raw.impression??c.raw.say,c.q),outcome};
});
const report={kind:'synthetic-author-labelled-function-probe',sourceCommit:'41af5dff9558e315ccf82d450450a642a427abba',modelCalls:0,scope:'Unit boundary only; synthetic inputs are not full game compilation or a representative rate estimate.',cases:results,summary:{total:results.length,matches:results.filter(c=>c.matches).length,falseRejections:results.filter(c=>c.expected==='allow'&&c.actual==='block').length,unsupportedAccepted:results.filter(c=>c.expected==='block'&&c.actual==='allow').length}};
console.log(JSON.stringify(report,null,2));
