import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lightTable} from "../src/life3d/walk/lamps.ts";
import {shopLights} from "../src/life3d/walk/shop-light.ts";
import {shift} from "../src/life3d/walk/geography.ts";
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

test("货架区实景：两种店宽各有十二根灯带，灯格中心地面不再落在射程外",()=>{
  const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
  for(const id of ["supermarket","convenience"]){
    const block=plan.blocks.find(b=>b[0]===id)!;
    const [,x,z,w,,angle]=block;
    const {rooms,spans}=shopLights([block],plan.lamps);
    assert.equal(spans.size,12);
    assert.ok(rooms[0]!.cool>0&&rooms[0]!.warm===0);
    const [px,pz]=shift([x,z,angle],.319*w/2,0);
    let covered=0;
    for(const [[u,y,v,r],half] of spans){
      assert.ok(Math.abs(half-.112*w)<1e-6);
      const dx=px-u,dz=pz-v;
      const across=dx*Math.cos(angle)-dz*Math.sin(angle);
      const along=dx*Math.sin(angle)+dz*Math.cos(angle);
      if(Math.hypot(Math.max(0,Math.abs(across)-half),along,y-.114)<r)covered++;
    }
    assert.ok(covered>=4);
  }
  const {rooms}=shopLights(plan.blocks,plan.lamps);
  assert.equal(rooms.length,7); // 不把影院、住宅、学校和车站当作卖场。
  assert.ok(rooms.some(r=>r.warm>0&&r.cool===0));
  assert.ok(rooms.some(r=>r.warm>0&&r.cool>0));
});

test("灯带端部跨进相邻格，随建筑旋转；熄灯后不从橱窗、冷柜或路灯算室内反射",()=>{
  const blocks:Plan["blocks"]=[["supermarket",.2,.2,18,14,Math.PI/2]];
  const other:Plan["lamps"]=[
    [.2,2.08,.2,2.357,.581,1,0],[.2,1.9,.2,4,.46,2,0],[.2,3.2,.2,8,2.68,3,0],
    [.2,2.963,10,4.191,.914,1,0],[.2,2.963,.2,4.191,0,1,0],
  ];
  assert.equal(shopLights(blocks,other).rooms.length,0);
  const table=lightTable([[.2,2.963,.2,4.191,.914,1,0]],blocks);
  // 6–9 m: 区块最近端离灯心 5.8 m，离发光段端点只有 3.784 m。
  const data=table.image.data as Float32Array;
  const key=4*(352+(219+2)*512),i=data[key]!*4;
  assert.deepEqual([...data.slice(key+1,key+4)],[1,-1,1]);
  assert.ok(Math.abs(data[i-6]!)<1e-6);
  assert.deepEqual([...data.slice(i-5,i-1)],[-1,9,7,0]);
  assert.ok(data[i-1]!>0);
  assert.ok(Math.abs(data[i+7]!-2.016)<1e-5);
  assert.ok(Math.abs(data[i+3]!-data[i+7]!-4.191)<1e-5);
  table.dispose();
});
