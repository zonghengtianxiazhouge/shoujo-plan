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
