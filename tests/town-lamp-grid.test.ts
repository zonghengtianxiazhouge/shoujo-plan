import test from "node:test";
import assert from "node:assert/strict";
import {lightTable} from "../src/life3d/walk/lamps.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

// Read the one-metre headers as illumination() does. The intensity identifies
// each lamp, so a missing, duplicated or reordered source fails the check.
function lists(data:Float32Array,x:number,z:number){
  const key=4*(Math.floor(x)-16+(Math.floor(z)+611)*512);
  let offset=4*data[key]!;
  const take=(n:number)=>Array.from({length:n},()=>{
    const id=data[offset+4];
    offset+=8;
    return id;
  });
  return [take(data[key+1]!),take(data[key+2]!),take(data[key+3]!)];
}

test("校内按一米格筛灯，跨格灯和上下层各自保留原序，屋顶不受室内灯照射",()=>{
  const lamps:Plan["lamps"]=[
    [16.2,1,-89.8,.3,1,0,.1],[17.8,5,-89.8,.3,2,1,0],
    [17,4,-89.8,.4,3,2,0],[17,2,-89.8,.4,4,0,.2],
    [17.9,3,-89.8,.2,5,3,0],[16.2,2,-88.2,.3,6,1,0],
    [95.9,6,-83.91,.5,7,0,0],[16.1,2,-98.09,.5,8,0,0],
  ];
  const table=lightTable(lamps);
  const data=table.image.data as Float32Array;
  assert.deepEqual(lists(data,16.999,-89.8),[[],[1,4],[3]]);
  assert.deepEqual(lists(data,17,-89.8),[[],[4,5],[2,3]]);
  assert.deepEqual(lists(data,16.2,-88.2),[[],[6],[]]);
  assert.deepEqual(lists(data,95.99,-83.901),[[],[],[7]]);
  assert.deepEqual(lists(data,16.01,-98.099),[[],[8],[]]);
  table.dispose();
});

test("校内临界灯保留逐灯判断，额外楼层有灯时保留完整序列",()=>{
  const table=lightTable([
    [19,3.52,-91,1,1,0,0],[19,4,-91,1,2,1,0],
    [35,1,-93,1,3,1,0],[35,8,-93,1,4,0,0],[35,6,-93,1,5,1,0],
  ]);
  const data=table.image.data as Float32Array;
  assert.deepEqual(lists(data,19,-91),[[1,2],[],[]]);
  assert.equal(data[4*(19-16+(611-91)*512)+2],-1);
  assert.deepEqual(lists(data,35,-93),[[3,4,5],[3],[5]]);
  table.dispose();
});

// Decode the three compact fields as the shader does. The same table
// supplies both the portrait lights and the architecture.
function schoolRecords(data:Float32Array,x:number,z:number,floor:number){
  const k=4*(Math.floor(x)-16+(Math.floor(z)+611)*512);
  const pos=data[k]!,count=data[k+1]!,first=data[k+2]!;
  const inside=first>=0&&(floor===0||floor===1);
  const rows=inside?data[k+2+floor]!:Math.max(0,count);
  const skip=inside&&floor===1?first:0;
  const start=pos+(inside?(count<0?skip-count:2*(count+skip)):0);
  return Array.from({length:rows},(_,i)=>{
    const j=4*(start+(count<0?i:2*i));
    if(count>=0)return [...data.slice(j,j+7)];
    const profile=data[j+3]!;
    assert.ok(profile>=0&&profile< -count);
    const p=4*(pos+profile);
    return [...data.slice(j,j+3),...data.slice(p,p+4)];
  });
}

test("密集教室共用灯型；跨楼层、跨材质保持七个浮点数和原累加顺序",()=>{
  const lamps:Plan["lamps"]=[];
  for(let i=0;i<13;i++){
    const p=i%3;
    lamps.push([40+i*.065,i%2?6.13:2.31,-90.23,4.36+p,.856+p,p,p?.251:0]);
  }
  const key=4*(40-16+(611-91)*512);
  const table=lightTable(lamps),data=table.image.data as Float32Array;
  assert.deepEqual([...data.slice(key+1,key+4)],[-3,7,6]);
  for(const floor of [-1,0,1,2]){
    const expected=lamps.filter(l=>Math.floor((l[1]+.08)/3.6)===floor);
    assert.deepEqual(schoolRecords(data,40.9,-90.3,floor),expected.map(l=>l.map(Math.fround)));
  }
  table.dispose();
  // More profiles than the fast path can store must not be quantized.
  lamps.push([40.1,2.2,-90.3,4.36,.8561,0,0]);
  const extra=lightTable(lamps),other=extra.image.data as Float32Array;
  assert.equal(other[key+1],0);
  assert.deepEqual(schoolRecords(other,40.9,-90.3,0),lamps.filter(l=>l[1]<3).map(l=>l.map(Math.fround)));
  extra.dispose();
});

test("只有整格纯路灯才允许晴天略过，近灯阴影、窗光与浮点边界均留在原路径",()=>{
  const lamps:Plan["lamps"]=[
    [1,4,1,1,1,3,0],[7,4,1,1,1,3,.1],[13,4,1,1,1,3,0],
    [13,4,1,1,1,2,0],[19,4,1,1,1,2.50000001,0],
  ];
  const table=lightTable(lamps),data=table.image.data as Float32Array;
  assert.deepEqual([1,7,13,19].map(x=>data[4*(Math.floor(x/3)+352+219*512)+2]),[-2,-1,-1,-1]);
  table.dispose();
});
