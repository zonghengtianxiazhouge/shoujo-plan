'use strict';

// Mirrors provider-api's *text-only* request grammar. The host, never the renderer,
// chooses the endpoint, method and headers. Only player-selected services can be reached.
const suffixes = new Map([['chat','chat/completions'], ['responses','responses'], ['anthropic','messages']]);
const efforts = new Set(['none','minimal','low','medium','high','xhigh','max']);
const modelId = /^[a-z\d][a-z\d._:/@+-]{0,191}$/i;
const requestId = /^[a-z\d][a-z\d._-]{0,79}$/i;
const string = x => typeof x === 'string';
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, allowed) => record(x) && Object.keys(x).every(k => allowed.includes(k));
const has = (x,k) => Object.hasOwn(x,k);
const tokens = x => Number.isSafeInteger(x) && x > 0 && x <= 32768;
const BAD = '模型请求的格式或范围不受支持';
function check(ok) { if (!ok) throw Error(BAD); }

function providerAddress(raw, protocol) {
  check(string(raw) && raw.length <= 512 && /^[\x21-\x7e]+$/.test(raw) && !/[\\?#%]/.test(raw));
  let u;
  try { u = new URL(raw); } catch { throw Error(BAD); }
  check(!u.username && !u.password && (u.protocol === 'https:' ||
    u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)));
  check(/^\/[a-z\d._~/-]*$/i.test(u.pathname));
  let prefix = u.pathname.replace(/\/+$/,'').replace(/\/(?:chat\/completions|models|responses|messages)$/,'');
  if (!prefix && (protocol === 'anthropic' || u.hostname === 'api.openai.com')) prefix = '/v1';
  return u.origin + prefix;
}

// Rebuild the exact grammar from this request, including the dated evidence
// keys. A cached developer block is never authority for today's choices.
function checkVoiceFormat(model, prompt, text) {
  const hearing=text?.format?.name==='voice_hearing_v1';
  check((hearing?['gpt-6-luna','gpt-6.1-terra']:['gpt-6.2-sol','gpt-6.3-astra']).includes(model));
  const format=hearing?require('./host-voice-hearing.cjs'):require('./host-voice-review.cjs');
  try {check(require('node:util').isDeepStrictEqual(text,format(prompt)));}
  catch {throw Error(BAD);}
}

function completionBody(protocol, raw, base) {
  check(string(raw) && raw.length <= 256*1024 && Buffer.byteLength(raw) <= 256*1024);
  let b;
  try { b = JSON.parse(raw); } catch { throw Error(BAD); }
  check(record(b) && string(b.model) && modelId.test(b.model));
  // Up to 100 historical game exchanges (two text messages each) and
  // the current user entry. Only Chat Completions has an initial system row.
  const validMessages = (rows,system=false) => Array.isArray(rows) &&
    rows.length > Number(system) && rows.length <= 201 + Number(system) &&
    rows[Number(system)]?.role === 'user' && rows.at(-1)?.role === 'user' &&
    rows.every((m,i) => keys(m,['role','content']) && string(m.content) &&
      (system && i === 0 ? m.role === 'system' : ['user','assistant'].includes(m.role)));
  if (protocol === 'responses' && has(b,'prompt_cache_options')) {
    // One developer prefix, then either the scoped format and current user
    // text or ordinary dialogue. No tools, retention overrides or cache IDs.
    check(base==='https://api.openai.com/v1' && ['gpt-6.1-terra','gpt-6.2-sol','gpt-6.3-astra'].includes(b.model));
    check(keys(b,['model','input','max_output_tokens','store','reasoning','prompt_cache_options']) &&
      keys(b.prompt_cache_options,['mode']) && b.prompt_cache_options.mode==='explicit' &&
      tokens(b.max_output_tokens) && b.store===false && Array.isArray(b.input) && b.input.length>=2 && b.input.length<=202);
    const block=content=>Array.isArray(content) && content.length===1 &&
      keys(content[0],['type','text','prompt_cache_breakpoint']) && content[0].type==='input_text' &&
      string(content[0].text) && keys(content[0].prompt_cache_breakpoint,['mode']) &&
      content[0].prompt_cache_breakpoint.mode==='explicit';
    const [first,...messages]=b.input;
    check(keys(first,['role','content']) && first.role==='developer' && block(first.content));
    if(messages[0]?.type==='configuration_update'){
      const [update,current]=messages;
      check(messages.length===2 && keys(update,['type','text']) && keys(current,['role','content']) &&
        current.role==='user' && string(current.content));
      checkVoiceFormat(b.model,current.content,update.text);
    }else{
      check(['gpt-6.2-sol','gpt-6.3-astra'].includes(b.model) && messages[0]?.role==='user' &&
        messages.at(-1)?.role==='user' && string(messages.at(-1).content));
      let marks=0;
      for(const m of messages)check(keys(m,['role','content']) && ['user','assistant'].includes(m.role) &&
        (string(m.content) || m.role==='user' && block(m.content) && ++marks<=2));
    }
  } else if (protocol === 'responses') {
    check(keys(b,['model','instructions','input','max_output_tokens','store','reasoning','text']) &&
      (string(b.input) || validMessages(b.input)) && string(b.instructions) && tokens(b.max_output_tokens) && b.store === false);
    // Never forward an arbitrary renderer-supplied schema or an extra tool.
    if(has(b,'text')){
      check(base==='https://api.openai.com/v1' && string(b.input));
      checkVoiceFormat(b.model,b.input,b.text);
    }
  } else if (protocol === 'anthropic') {
    check(keys(b,['model','system','messages','max_tokens','thinking','output_config']) &&
      string(b.system) && validMessages(b.messages) && tokens(b.max_tokens));
  } else {
    check(keys(b,['model','messages','stream','max_tokens','max_completion_tokens',
      'reasoning','reasoning_effort','enable_thinking','thinking','temperature','response_format']) &&
      validMessages(b.messages,true) && b.stream === false &&
      has(b,'max_tokens') !== has(b,'max_completion_tokens') && tokens(b.max_tokens ?? b.max_completion_tokens));
  }
  for (const k of ['reasoning','output_config']) if (has(b,k)) {
    check(keys(b[k],['effort']) && efforts.has(b[k].effort));
  }
  if (has(b,'temperature')) check(typeof b.temperature === 'number' && Number.isFinite(b.temperature) && b.temperature >= 0 && b.temperature <= 2);
  if (has(b,'response_format')) check(keys(b.response_format,['type']) && b.response_format.type === 'json_object');
  if (has(b,'reasoning_effort')) check(efforts.has(b.reasoning_effort));
  if (has(b,'enable_thinking')) check(typeof b.enable_thinking === 'boolean');
  if (has(b,'thinking')) check(keys(b.thinking,['type']) && ['disabled','enabled','adaptive'].includes(b.thinking.type));
  // Serialize the validated shape, not an ambiguous raw object with duplicate fields.
  return JSON.stringify(b);
}

function prepare(p) {
  check(keys(p,['id','baseURL','protocol','operation','apiKey','body','afterId']) &&
    string(p.id) && requestId.test(p.id) && suffixes.has(p.protocol) &&
    ['models','completion'].includes(p.operation) && string(p.apiKey) && p.apiKey.length <= 4096 &&
    !/[^\x21-\x7e]/.test(p.apiKey));
  const base = providerAddress(p.baseURL,p.protocol);
  const listing = p.operation === 'models';
  const url = new URL(base + '/' + (listing ? 'models' : suffixes.get(p.protocol)));
  check(listing ? !has(p,'body') : !has(p,'afterId'));
  const init = {method:listing ? 'GET':'POST',headers:{},credentials:'omit',redirect:'error',cache:'no-store',
    referrerPolicy:'no-referrer'};
  if (p.protocol === 'anthropic') {
    init.headers['anthropic-version'] = '2023-06-01';
    if (p.apiKey) init.headers['x-api-key'] = p.apiKey;
    if (listing) url.searchParams.set('limit','100');
  } else if (p.apiKey) init.headers.Authorization = 'Bearer ' + p.apiKey;
  if (has(p,'afterId')) {
    check(p.protocol === 'anthropic' && listing && string(p.afterId) && modelId.test(p.afterId));
    url.searchParams.set('after_id',p.afterId);
  }
  if (!listing) {
    init.headers['Content-Type'] = 'application/json';
    init.body = completionBody(p.protocol,p.body,base);
  }
  return {url:url.href,base,protocol:p.protocol,init,limit:listing ? 1024*1024:256*1024};
}

// Saved keys often look like long opaque secrets, but custom local services
// can legitimately accept short words (even "ok"). Short words need textual
// equality or an explicit credential label; ordinary envelope keys and
// substrings are not evidence of reflection.
function rejectSavedEcho(reply,savedKey) {
  const bytes=Buffer.from(savedKey), base64=bytes.toString('base64');
  const spellings=[...new Set([savedKey,base64,base64.replace(/=+$/,''),bytes.toString('base64url')])];
  const distinctive=savedKey.length>=12;
  const bad=()=>{throw Error('服务意外返回凭证');};
  const label=/\bbearer\s+|(?:\b(?:proxy[-_ ]?)?authorization|\b(?:x[-_ ]?)?api[-_ ]?key|\bcredential|密钥)["']?\s*[:=：]\s*["'`]?/gi;
  const named=/^(?:authorization|proxyauthorization|apikey|xapikey|credential)$/i;
  function candidates(value){
    const result=[value];
    // Providers may encode an already escaped JSON string again. Bound the
    // work per string, and never send an undecidable encoded chain onward.
    for(let depth=0;depth<4;depth++){
      const decoded=value.replace(/\\u([0-9a-f]{4})/gi,(_m,b)=>String.fromCharCode(parseInt(b,16)))
        .replace(/%([0-7][0-9a-f])/gi,(_m,b)=>String.fromCharCode(parseInt(b,16)));
      if(decoded===value)return result;
      result.push(decoded);value=decoded;
    }
    if(/\\u[0-9a-f]{4}|%[0-7][0-9a-f]/i.test(value))bad();
    return result;
  }
  function contains(value,exact=false){
    return candidates(value).some(text=>{
      if(distinctive && spellings.some(key=>text.includes(key)) ||
        exact && spellings.includes(text.trim()))return true;
      for(const m of text.matchAll(label)){
        const tail=text.slice(m.index+m[0].length);
        if(spellings.some(key=>tail.startsWith(key) &&
          (tail.length===key.length||/[\s"'\x60,;}.\])，。]/.test(tail[key.length]))))return true;
      }
      return false;
    });
  }
  const nodes=[{value:reply,auth:false}];
  while(nodes.length){
    const {value,auth}=nodes.pop();
    if(string(value)){if(contains(value,auth||value===reply))bad();}
    else if(value&&typeof value==='object'){
      if(Array.isArray(value)){
        const parts=value.map(p=>string(p)?p:p?.text??p?.refusal??p?.content??p?.id).filter(string);
        if(parts.length>1&&contains(parts.join(''),true))bad();
      }
      for(const [field,child] of Object.entries(value)){
        if(distinctive&&contains(field))bad();
        nodes.push({value:child, auth:auth||named.test(field.replace(/[^a-z]/gi,''))});
      }
    }
  }
  // Check each public part individually, since diagnostics stores parts even
  // for replies the provider adapter will reject (notably Responses refusals).
  // Also check like-type parts joined as a defence against split echoes.
  // Status, hidden reasoning and other structural strings aren't public text.
  const fragments=(blocks,type,field)=>Array.isArray(blocks)?
    blocks.flatMap(b=>b?.type===type&&string(b[field])?[b[field]]:[]):[];
  const messages=[];
  for(const choice of Array.isArray(reply?.choices)?reply.choices:[]){
    const chat=choice?.message;
    messages.push(chat?.content,chat?.refusal,choice?.text);
    if(Array.isArray(chat?.content))for(const block of chat.content)messages.push(block?.text,block?.refusal);
  }
  for(const model of Array.isArray(reply?.data)?reply.data:[])messages.push(model?.id,model?.display_name);
  messages.push(reply?.last_id,reply?.output_text);
  const responseBlocks=Array.isArray(reply?.output)?reply.output.flatMap(b=>
    b?.type==='message'&&b.role==='assistant'&&Array.isArray(b.content)?b.content:[]):[];
  for(const parts of [fragments(reply?.content,'text','text'),fragments(responseBlocks,'output_text','text'),
    fragments(responseBlocks,'refusal','refusal')]){
    for(const part of parts)messages.push(part);
    if(parts.length>1)messages.push(parts.join(''));
  }
  function dialogue(value) {
    const text=value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i,'$1');
    if(contains(text,true))bad();
    if(/^[{["]/.test(text)){
      let payload;try{payload=JSON.parse(text);}catch{return;}
      const todo=[payload];
      while(todo.length){
        const item=todo.pop();
        if(string(item)){if(contains(item,true))bad();}
        else if(item&&typeof item==='object')for(const child of Object.values(item))todo.push(child);
      }
    }
  }
  for(const message of messages)if(string(message)&&message)dialogue(message);
}

async function boundedReply(res, limit, savedKey) {
  if (!res.ok) {
    // Only integer counters may cross IPC. Never forward error text, provider
    // names, request IDs or arbitrary nested fields from the rejected document.
    const empty={status:res.status,text:''};
    try {
      const body=await readReply(res,limit);
      const raw=JSON.parse(body)?.usage;
      const usage={};
      const count=n=>Number.isSafeInteger(n)&&n>=0;
      for(const k of ['prompt_tokens','completion_tokens','input_tokens','output_tokens']){
        if(count(raw?.[k]))usage[k]=raw[k];
      }
      for(const k of ['cache_read_input_tokens','cache_creation_input_tokens']){
        if(raw?.[k]==null)continue;
        if(!count(raw[k]))return empty;
        usage[k]=raw[k];
      }
      if(!('prompt_tokens' in usage && 'completion_tokens' in usage) &&
         !('input_tokens' in usage && 'output_tokens' in usage))return empty;
      return {status:res.status,text:JSON.stringify({usage})};
    } catch { return empty; }
  }
  const text=await readReply(res,limit);
  const reply=JSON.parse(text);
  if(savedKey)rejectSavedEcho(reply,savedKey);
  // Forward the checked value, never shadowed duplicate fields.
  return {status:res.status,text:savedKey?JSON.stringify(reply):text};
}

async function readReply(res,limit) {
  const reader = res.body?.getReader();
  if (!reader) throw Error('服务没有返回数据');
  const parts = []; let n = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > limit) { void reader.cancel().catch(()=>{}); throw Error('服务返回过大'); }
      parts.push(value);
    }
    return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n));
  } finally { reader.releaseLock(); }
}

function createModelHost({fetcher,resolveSaved,timeout=45_000}) {
  const selected = new Map(), running = new Map();
  return {
    // A trusted click selects either one catalogue or the actual configuration
    // (default plus up to seven task routes). Selection cannot send any data.
    select(action,services) {
      check(['list','connect'].includes(action) && Array.isArray(services) &&
        services.length>0 && services.length<=(action==='list'?1:8));
      const routes=new Set(services.map(row=>{
        check(keys(row,['protocol','baseURL']) && suffixes.has(row.protocol));
        return row.protocol+' '+providerAddress(row.baseURL,row.protocol);
      }));
      check(new Set([...selected.keys(),...routes]).size<=32);
      for (const route of routes) if(action==='connect'||!selected.has(route))selected.set(route,action);
    },
    async run(p) {
      const saved=record(p)&&has(p,'savedCredential');
      const {savedCredential,...request}=p??{};
      check(!saved || !has(p,'apiKey') && typeof resolveSaved==='function');
      const spec=prepare(saved?{...request,apiKey:''}:p), id=p.id;
      const action=selected.get(spec.protocol+' '+spec.base);
      if(!action || action==='list' && request.operation!=='models') throw Error('请先在模型设置中选择这个服务');
      const binding=saved?{base:spec.base,protocol:spec.protocol,
        ...(request.operation==='completion'?{model:JSON.parse(spec.init.body).model}:{})}:undefined;
      if (running.size >= 8 || running.has(id)) throw Error('模型请求过多或编号重复');
      const controller = new AbortController();
      const active={controller,lane:saved?savedCredential?.lane:undefined};
      running.set(id,active);
      // The deadline includes the saved credential lookup and transport.
      const timer = setTimeout(()=>controller.abort(),timeout);
      const {signal} = controller;
      const cancelled = new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('模型请求已取消或超时')),{once:true}));
      try {
        const savedKey=saved?await Promise.race([resolveSaved(savedCredential,binding),cancelled]):undefined;
        try {
          const actual=saved?prepare({...request,apiKey:savedKey}):spec;
          signal.throwIfAborted();
          return await Promise.race([fetcher(actual.url,{...actual.init,signal})
            .then(res=>boundedReply(res,actual.limit,savedKey)),cancelled]);
        } catch { throw Error(signal.aborted ? '模型请求已取消或超时':'无法连接模型服务或返回的数据无效'); }
      } finally {
        clearTimeout(timer);
        if (running.get(id) === active) running.delete(id);
      }
    },
    cancel(id) { if (string(id) && requestId.test(id)) running.get(id)?.controller.abort(); },
    revokeLane(lane) { for (const item of running.values()) if(item.lane===lane) item.controller.abort(); },
    reset() {
      selected.clear();
      for (const item of running.values()) item.controller.abort();
      running.clear();
    }
  };
}
module.exports = {prepare, createModelHost, providerAddress};
