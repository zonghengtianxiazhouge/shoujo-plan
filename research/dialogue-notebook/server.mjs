import {shadowQueue} from './shadow.mjs';
import { localCompletion, localModel, localEffort } from './local-model.mjs';
import { directNotebook, directVariant } from './direct.mjs';
import http from 'node:http';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const source=resolve(process.argv[2] || '../mio-narrative-card'), port=Number(process.env.NOTEBOOK_PORT || 43819);
const dir=resolve(process.argv[3] || 'dist/dialogue-notebook-local'), file=join(dir,'notebook.json');
const revision=execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(revision!=='41f0551bdd49430228e930f4f10c1525a3b61ed0')throw Error('请选择 #71 已记录版本的 mio-narrative-card 工作目录。');
const lib=p=>import(pathToFileURL(join(source,'src',p)).href);
const [{officialTown},{bindMioSession},{interactionView},{providerCompletion},{townInteractionMock}]=await Promise.all(
 ['app/town-session.ts','app/mio-session.ts','interaction/state.ts','adapters/provider-api.ts','model/town-mock.ts'].map(lib));
const local=process.argv.includes('--local'),town=officialTown(),model=local?localModel:'gpt-6.2-sol',effort=local?localEffort:'low';
mkdirSync(dir,{recursive:true});
const book=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{version:1,id:randomUUID(),started:new Date().toISOString(),
 revision,model,effort,variant:'mio-v1-free-two-stage',turns:[],snapshot:null};
if(book.version!==1||book.revision!==revision)throw Error('这份手记不是当前实验版本。');
const legacy=process.argv.includes('--legacy'), baseline='mio-v1-free-two-stage';
const route=legacy?baseline:directVariant;
if(legacy&&book.turns.some(t=>t.variant===directVariant))throw Error('复现旧流程请使用独立的旧手记目录。');
const engine=book.snapshot?town.restore(book.snapshot):town.start(undefined,true);
if(!book.snapshot)engine.advanceVirtual(60*60_000);
function save(){writeFileSync(file+'.tmp',JSON.stringify(book),'utf8');renameSync(file+'.tmp',file)}
for(const t of book.turns)if(t.status==='pending'){t.status='failed';t.error='上次服务中断，这一轮未完成。'}
book.snapshot=engine.snapshot();save();
const session=legacy?bindMioSession(engine,town):null;
const direct=legacy?null:await directNotebook(lib,town,engine);
let current=null;
const shadow=local&&direct?shadowQueue(book,save,()=>!!current):null;
async function respond(r){
 if(!['understand','express'].includes(r.task))return townInteractionMock.respond(r);
 const c={stage:r.task,started:new Date().toISOString()};current.calls.push(c);
 try{
  const result=local?await localCompletion(r,c,save):await providerCompletion({protocol:'responses',baseURL:'https://api.openai.com/v1',effort},model,
   process.env.OPENAI_API_KEY,r.system,r.prompt,r.settings.maxOutput,r.signal,async(url,init)=>{
    c.request=JSON.parse(init.body);save();
    const response=await fetch(url,init);c.http=response.status;
    if(response.ok){const data=await response.clone().json();c.servedModel=data.model;c.servedEffort=data.reasoning?.effort;
     c.output=(data.output??[]).filter(x=>x.type==='message').flatMap(x=>x.content??[]).filter(x=>x.type==='output_text').map(x=>x.text);
     if(data.model!==model || data.reasoning?.effort!==effort)throw Error('服务回报的模型或思考档位不一致');}
    return response;
   });
  c.result=result.text;c.usage=result.usage;return result;
 }catch(e){c.error=e.message;throw e}finally{c.finished=new Date().toISOString();save()}
}
if(legacy)session.ordinary({respond},false,true);
function view(){return {configured:local||Boolean(process.env.OPENAI_API_KEY),local,busy:!!current,shadowEnabled:!!shadow,judging:book.turns.some(t=>['running','queued'].includes(t.judgment?.status)),model,effort,route,
 turns:book.turns.map(({calls,receipt,jobs,judgment,...t})=>t)}}
async function send(input){
 const t={id:randomUUID(),model,effort,variant:route,...(direct?{contextEdition:'dated-dialogue-v2',replyFormat:'speech-only'}:{}),number:book.turns.length+1,input,at:new Date().toISOString(),gameTime:engine.nowMs,status:'pending',note:'',calls:[]};
 current=t;book.turns.push(t);const turnId='talk-'+engine.historySize;
 try{save();
  if(direct){
   const r=direct.prepare(input,book.turns);
   if(shadow)await shadow.waitForSlot();
   const answer=await respond(r);
   t.reply=answer.text;t.status='delivered';
   if(shadow)t.judgment={version:2,status:'queued'};
   return;
  }
  await session.say(input);
  const s=interactionView(engine),turn=s.turns[turnId];
  t.turnId=turnId;t.receipt=turn?.receipt;t.jobs=Object.values(s.jobs).filter(j=>j.owner===turnId);
  if(turn?.reply?.mode==='model'){t.reply=turn.reply.text;t.status='delivered'}
  else if(turn?.silence?.mode==='model'){t.status='silent'}
  else throw Error(t.calls.find(c=>c.error)?.error || t.jobs.find(j=>j.error)?.error || '这一轮没有送达人物对白');
 }catch(e){t.status='failed';t.error=e.message}
 finally{current=null;book.snapshot=engine.snapshot();save()}
}
const origin='http://127.0.0.1:'+port;
const html=readFileSync(fileURLToPath(new URL('./index.html',import.meta.url)));
const server=http.createServer(async(req,res)=>{
 const reply=(code,data,type='application/json; charset=utf-8')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});res.end(type.startsWith('application/json')?JSON.stringify(data):data)};
 try{
  if(req.headers.host!==new URL(origin).host)return reply(403,{error:'只接受本机页面请求。'});
  if(req.method==='GET'){
   if(req.url==='/')return reply(200,html,'text/html; charset=utf-8');
   if(req.url==='/state')return reply(200,view());
   if(req.url==='/export'){res.setHeader('Content-Disposition','attachment; filename="mio-notebook.json"');const {snapshot,...data}=book;return reply(200,{...data,route,activeModel:model,activeEffort:effort,turns:data.turns.map(t=>({model:data.model,effort:data.effort,variant:baseline,...t}))})}
  }
  if(req.method!=='POST'||!['/say','/note'].includes(req.url))return reply(404,{error:'页面不存在'});
  if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(403,{error:'请从手记页面操作。'});
  let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(body.length>12000)return reply(413,{error:'内容太长。'})}
  const x=JSON.parse(body),text=x.text;
  if(typeof text!=='string')return reply(400,{error:'缺少文字。'});
  if(req.url==='/note'){
   const t=book.turns.find(t=>t.id===x.id);if(!t||text.length>4000)return reply(400,{error:'批注无效或超过 4000 字。'});
   t.note=text;save();
  }else{
   if(current)return reply(409,{error:'上一轮还没结束。'});
   if(!local&&!process.env.OPENAI_API_KEY)return reply(503,{error:'本机未配置模型连接。'});
   if(!text.trim()||text.length>480)return reply(400,{error:'消息需为 1 至 480 字。'});
   await send(text);
  }
  reply(200,view());
  if(shadow)setImmediate(shadow.kick);
 }catch(e){reply(500,{error:e.message})}
});
server.listen(port,'127.0.0.1',()=>{console.log(origin);if(shadow)setImmediate(shadow.kick)});
