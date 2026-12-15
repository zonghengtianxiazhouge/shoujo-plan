// No remote credentials or redirects on this loopback-only connection.
const localBase='http://127.0.0.1:18081/v1';
export const localModel='qwen4-35b-a3b-custom-sc117-qwen4-compact';
export const localEffort='xhigh';
export async function localCompletion(r,c,save){
 const body={model:localModel,messages:[{role:'system',content:r.system},{role:'user',content:r.prompt}],
  reasoning_effort:localEffort,stream:false,...(r.jsonObject?{response_format:{type:'json_object'}}:{})};
 c.request=body;c.endpoint=localBase+'/chat/completions';save();
 const res=await fetch(c.endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(body),signal:r.signal});
 c.http=res.status;
 if(!res.ok){const detail=(await res.text()).slice(0,480);throw Error('本机模型 HTTP '+res.status+'：'+detail)}
 const data=await res.json(),choice=data.choices?.[0];
 c.servedModel=data.model;
 if(data.model!==localModel)throw Error('本机返回的模型与选定模型不同：'+data.model);
 if(choice?.finish_reason!=='stop')throw Error('本机模型没有生成完整回复：'+(choice?.finish_reason??'无结果'));
 const text=choice.message?.content;
 if(typeof text!=='string'||!text.trim())throw Error('本机模型没有返回可见对白。');
 c.output=[text];return {text,usage:data.usage};
}
