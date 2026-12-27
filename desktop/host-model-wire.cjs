'use strict';

// Pure wire grammar, shared by the host and the bundled client. Never import
// the host's transport, credentials or Electron capabilities into this module.
const suffix = Object.freeze({chat:'chat/completions',responses:'responses',anthropic:'messages'});
function providerAddress(raw, protocol) {
  const invalid=()=>{throw Error('API 地址须使用 HTTPS，或使用 HTTP 本机地址；不要包含凭证、查询参数或锚点');};
  if (typeof protocol!=='string' || !Object.hasOwn(suffix,protocol) || typeof raw!=='string' || raw.length>512 ||
      !/^[\x21-\x7e]+$/.test(raw) || /[\\?#%]/.test(raw)) invalid();
  let url;
  try {url=new URL(raw);} catch {throw Error('请输入完整的 API 基础地址');}
  if (url.username || url.password || !/^\/[a-z\d._~/-]*$/i.test(url.pathname) ||
      !(url.protocol==='https:' || url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) invalid();
  // Strip a pasted operation and its separators, not arbitrary slashes
  // inside a custom gateway's own namespace.
  let path=url.pathname.replace(/\/+$/,'').replace(/\/+(?:chat\/+completions|models|responses|messages)$/,'');
  if (!path && (protocol==='anthropic' || url.hostname==='api.openai.com')) path='/v1';
  return url.origin+path;
}

// Keep readable rejection details separate from whether text can be used.
// A reply may carry hidden reasoning, but never a tool result or invocation.
function publicOutput(protocol, reply) {
  const parts=[];
  const add=text=>{
    if(typeof text!=='string')return false;
    parts.push(text);
    return true;
  };
  if(protocol==='chat'){
    const choices=reply?.choices, choice=Array.isArray(choices)?choices[0]:undefined;
    const message=choice?.message, finish=choice?.finish_reason;
    const text=add(message?.content);
    if(!text)add(message?.refusal);
    const tools=message?.tool_calls;
    return {finish,parts,complete:text && finish==='stop' && (message.role==null||message.role==='assistant') && message.refusal==null &&
      message.function_call==null && (tools==null || Array.isArray(tools) && tools.length===0)};
  }
  if(protocol==='anthropic'){
    const finish=reply?.stop_reason;
    let complete=(finish==='end_turn'||finish==='stop_sequence') && Array.isArray(reply.content);
    for (const block of Array.isArray(reply?.content)?reply.content:[]) {
      if (block?.type==='thinking'||block?.type==='redacted_thinking')continue;
      if (block?.type!=='text'||!add(block.text))complete=false;
    }
    return {finish,parts,complete};
  }
  const finish=reply?.status;
  const texts=[],refusals=[];
  let complete=finish==='completed' && Array.isArray(reply.output);
  for (const item of Array.isArray(reply?.output)?reply.output:[]) {
    if(item?.type==='reasoning')continue;
    if(item?.type!=='message'||item.role!=='assistant'||!Array.isArray(item.content)){
      complete=false;
      continue;
    }
    if(item.status!==undefined && item.status!=='completed')complete=false;
    for(const block of item.content){
      if(block?.type==='output_text' && add(block.text))texts.push(block.text);
      else {
        complete=false;
        if(block?.type==='refusal' && add(block.refusal))refusals.push(block.refusal);
      }
    }
  }
  return {finish,parts,complete,groups:texts.length&&refusals.length?[texts,refusals]:[]};
}

module.exports={suffix,providerAddress,publicOutput};
