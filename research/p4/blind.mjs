import {join} from 'node:path';
import {rows,save,judge,mini,client} from './api.mjs';
import {questions} from './voice.mjs';
import {cards,scenarios} from './scenes.mjs';
const design=[
 ['voice','A','B'],['voice','B','C'],['voice','C','D'],['voice','A','D'],
 ['bookmark','B','C'],['closure','C','D'],['tell','D','two'],['duplicate','D','two']
];
export function pairs(trials){
 let rng=431;const rand=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/2**32);
 const lookup=(id,arm)=>{const t=trials.find(x=>x.case===id&&x.arm===arm&&x.model===mini);
 if(!t?.valid)throw Error('No valid reply: '+id+' '+arm);return t.line;};
 const items=design.map(([id,a,b])=>({id,a,b,flip:rand()<.5,order:rand()})).sort((x,y)=>x.order-y.order);
 return items.map(({id,a,b,flip},i)=>{
   const arms=flip?[b,a]:[a,b],qs=id==='voice'?questions:[scenarios.find(x=>x.id===id).q];
   const candidate=arm=>qs.map((q,j)=>lookup(id==='voice'?'voice'+j:id,arm));
   return {key:{id,a,b,X:arms[0],Y:arms[1]},sheet:{编号:'P'+(1+i),角色:cards.lead,玩家各轮:qs,X:candidate(arms[0]),Y:candidate(arms[1])}};
 });
}
const rubrics='你是独立的中文对白编辑。按每组给出的角色与同一组玩家发言比较 X、Y。自然度：像真人接话、自然有回应，不奖篇幅或漂亮话。人格：是否贴合设定；多轮尤其看语气有无漂移、是否机械重复。两个维度分别选 X、Y 或 tie；确实相当就平，不考隐藏标准答案。理由不超过30字。';
const choice={type:'string',enum:['X','Y','tie']},value={type:'object',properties:{natural:choice,persona:choice,why:{type:'string'}},required:['natural','persona','why'],additionalProperties:false};
if(import.meta.main){
 const [mode='pack',dir='dist/p4-run']=process.argv.slice(2);
 if(!['pack','rate'].includes(mode))throw Error('mode: pack | rate');
 const pack=pairs(rows(join(dir,'trials.jsonl')));
 save(join(dir,'blind-sheets.json'),pack.map(x=>x.sheet));save(join(dir,'blind-key.json'),pack.map(x=>({编号:x.sheet.编号,...x.key})));
 if(mode==='rate'){
 const call=client(dir),ratings=[];
 for(const reverse of [false,true]){
   const seq=reverse?[...pack].reverse():pack;
   for(let i=0;i<seq.length;i+=2){
     const slice=seq.slice(i,i+2);
     const batch=slice.map(({sheet})=>({角色:sheet.角色,玩家各轮:sheet.玩家各轮,X:reverse?sheet.Y:sheet.X,Y:reverse?sheet.X:sheet.Y}));
     const result=await call('pair-'+Number(reverse)+'-'+i,judge,{instructions:rubrics,input:JSON.stringify(batch),max_output_tokens:480,
       text:{format:{type:'json_schema',name:'votes',strict:true,schema:{type:'object',properties:{first:value,second:value},required:['first','second'],additionalProperties:false}}}});
     if(result.status!=='completed')throw Error('Incomplete judge response');
     const v=JSON.parse(result.text);
     for(const [j,p] of slice.entries()){
       const item=v[j===0?'first':'second'];
       const decode=x=>x==='tie'?'tie':p.key[reverse?(x==='X'?'Y':'X'):x];
       ratings.push({pair:p.sheet.编号,reverse,id:p.key.id,a:p.key.a,b:p.key.b,natural:decode(item.natural),persona:decode(item.persona),why:item.why});
     }
   }
 }
 save(join(dir,'ratings.json'),ratings);
 }
}
