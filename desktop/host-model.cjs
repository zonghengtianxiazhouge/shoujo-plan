'use strict';

// Mirrors provider-api's *text-only* request grammar. The host, never the renderer,
// chooses the endpoint, method and headers. A new provider/protocol needs native consent.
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

function completionBody(protocol, raw) {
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
  if (protocol === 'responses') {
    check(keys(b,['model','instructions','input','max_output_tokens','store','reasoning']) &&
      (string(b.input) || validMessages(b.input)) && string(b.instructions) && tokens(b.max_output_tokens) && b.store === false);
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
    init.body = completionBody(p.protocol,p.body);
  }
  return {url:url.href,base,protocol:p.protocol,init,limit:listing ? 1024*1024:256*1024};
}

async function boundedReply(res, limit) {
  if (!res.ok) {
    void res.body?.cancel().catch(()=>{});
    // Don't send a provider error document (or echoed credentials) back to the game.
    return {status:res.status,text:''};
  }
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
    const text = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n));
    JSON.parse(text); // provider responses are consumed as JSON data, never markup.
    return {status:res.status,text};
  } finally { reader.releaseLock(); }
}

function createModelHost({consent,fetcher,timeout=45_000}) {
  const approved = new Set(), running = new Map();
  let epoch = 0, pending, lastDenial;
  async function ensure(spec) {
    const key = spec.protocol+' '+spec.base;
    if (approved.has(key)) return;
    const generation = epoch;
    if (pending && pending.key !== key || approved.size >= 32 ||
      lastDenial?.key === key && Date.now() - lastDenial.at < 3000) throw Error('尚未授权这个模型服务');
    if (!pending) {
      const ticket = {key};
      pending = ticket;
      ticket.promise = Promise.resolve().then(()=>consent(spec.base,spec.protocol)).then(ok=>{
        if (generation !== epoch) throw Error('模型请求已取消');
        if (!ok) { lastDenial={key,at:Date.now()}; throw Error('尚未授权这个模型服务'); }
        approved.add(key);
      }).finally(()=>{if (pending === ticket) pending = undefined;});
    }
    await pending.promise;
  }
  return {
    async run(p) {
      const spec = prepare(p), id = p.id;
      if (running.size >= 8 || running.has(id)) throw Error('模型请求过多或编号重复');
      const controller = new AbortController();
      running.set(id,controller);
      // Start deadline on receipt, including time waiting for the local consent sheet.
      const timer = setTimeout(()=>controller.abort(),timeout);
      const {signal} = controller;
      const cancelled = new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('模型请求已取消或超时')),{once:true}));
      try {
        await Promise.race([ensure(spec),cancelled]);
        signal.throwIfAborted();
        try {
          return await Promise.race([fetcher(spec.url,{...spec.init,signal})
            .then(res=>boundedReply(res,spec.limit)),cancelled]);
        } catch { throw Error(signal.aborted ? '模型请求已取消或超时':'无法连接模型服务或返回的数据无效'); }
      } finally {
        clearTimeout(timer);
        if (running.get(id) === controller) running.delete(id);
      }
    },
    cancel(id) { if (string(id) && requestId.test(id)) running.get(id)?.abort(); },
    reset() {
      epoch++; pending=undefined; lastDenial=undefined; approved.clear();
      for (const c of running.values()) c.abort();
      running.clear();
    }
  };
}
module.exports = {prepare, createModelHost};
