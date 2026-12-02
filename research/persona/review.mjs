import { readFileSync } from 'node:fs';
const [keyFile,sheetFile,ballotFile]=process.argv.slice(2);
const read=path=>JSON.parse(readFileSync(path,'utf8'));
if(!ballotFile)throw Error('用法：node research/persona/review.mjs private-key.json review.json votes.json');
const key=read(keyFile),sheets=read(sheetFile),votes=read(ballotFile);
const pairs=new Map(),counts={};
for(const k of key){
  const sheet=sheets.find(r=>r.sheet===k.sheet), ballots=votes.filter(v=>v.sheet===k.sheet);
  for(const dimension of ['fact','voice']){
    const vote=ballots.length===1 && ballots[0][dimension];
    const transcript=sheet&&[...sheet.left,...sheet.right].map(t=>t.text);
    const valid=vote && ['left','right','tie'].includes(vote.pick) && typeof vote.quote==='string' &&
      vote.quote.trim() && transcript?.some(text=>text.includes(vote.quote));
    const winner=valid ? vote.pick==='tie'?'tie':k[vote.pick] : 'invalid';
    const pair=[k.left,k.right].sort().join('/');
    const id=[k.id,pair,dimension].join(' ');
    pairs.set(id,[...(pairs.get(id)??[]),winner]);
  }
}
for(const [id,v] of pairs){
  const outcome=v.length!==2 || v.includes('invalid')?'invalid':v[0]!==v[1]?'position-disagreement':v[0];
  const group=id.split(' ').slice(1).join(' ');counts[group]??={};
  counts[group][outcome]=(counts[group][outcome]??0)+1;
}
console.log(JSON.stringify(counts,null,2));
