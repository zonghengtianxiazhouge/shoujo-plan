// Chest-space coverage, in millimetres. Project both sides of a posed sleeve.
const stride=122, height=211, scale=.29411764705882354
const midX=61, low=641.2
const cells=stride*height
const clamp=(z,a,b)=>Math.max(a,Math.min(b,z))
const ease=(a,b,t)=>{let f=clamp((t-a)/(b-a),0,1);return f*f*(3-2*f)}
const col=(x)=>Math.floor(x*scale+midX)
const row=(y)=>Math.floor((y-low)*scale)
function makeCloud(a,rows){
    const count=rows.length
    const bind=new Float32Array(count*3), skin=new Float32Array(count*4),bones=new Uint16Array(count*4)
    const all=new Set()
    for(let i=0;i<count;i++){
       let k=rows[i]
       for(let j=0;j<3;j++)bind[3*i+j]=a.position[3*k+j]*1000
       for(let j=0;j<4;j++){
          const index=4*k+j
          bones[i*4+j]=a.slot[index]*16
          skin[i*4+j]=a.weight[index]
          if(a.weight[index])all.add(a.slot[index])
       }
    }
    const posed=new Float32Array(count*3)
    // Sparse morph deltas come from the installed garment. Store only active
    // rows and preserve their original bind coordinates when the elbow unfolds.
    const rest=a.morphs?.length?bind.slice():null
    let version=a.positionAttr?.version
    const makeDrives=()=>(a.morphs||[]).map((attr,index)=>{
        const ids=[],offset=[]
        for(let i=0;i<count;i++){
            let j=rows[i]*3
            const delta=d=>1000*(attr.array[j+d]-(a.relative?0:a.position[j+d]))
            if(!delta(0)&&!delta(1)&&!delta(2))continue
            ids.push(i*3)
            for(let d=0;d<3;d++)offset.push(delta(d))
        }
        return {ids:Int32Array.from(ids),offset:Float32Array.from(offset),index}
    })
    let drives=makeDrives()
    const skinning=(m)=>{
        if(a.watch&&a.positionAttr?.version!==version){
            const dst=rest||bind,source=a.positionAttr.array
            for(let i=0;i<count;i++){
                const s=rows[i]*3,j=i*3
                dst[j]=1000*source[s];dst[j+1]=1000*source[s+1];dst[j+2]=1000*source[s+2]
            }
            version=a.positionAttr.version
            if(rest&&!a.relative)drives=makeDrives()
        }
        if(rest){
           bind.set(rest)
           for(const {ids,offset,index} of drives){
               const k=a.magnitudes[index]
               if(!k)continue
               for(let i=0;i<ids.length;i++)for(let d=0;d<3;d++)bind[ids[i]+d]+=k*offset[i*3+d]
           }
        }
        for(let i=0,h=0,j=0;i<count;i++,h+=3,j+=4){
            const a=bind[h],b=bind[h+1],c=bind[h+2]
            let x=0,y=0,z=0
            for(let k=0;k<4;k++){
                let w=skin[j+k];if(w===0)continue
                const off=bones[j+k]
                x+=w*(a*m[off]+b*m[off+4]+c*m[off+8]+m[off+12])
                y+=w*(a*m[off+1]+b*m[off+5]+c*m[off+9]+m[off+13])
                z+=w*(a*m[off+2]+b*m[off+6]+c*m[off+10]+m[off+14])
            }
            posed[h]=x;posed[h+1]=y;posed[h+2]=z
        }
        return posed
    }
    return {all,count,skinning,posed,bind}
}
function coverMesh(a,kind='uniform'){
    const tri=a.index,rows=[],dense=new Int32Array(a.position.length/3).fill(-1)
    // Collapse subcell edges of dense cloth exports only inside the collision
    // proxy. Keep seams and different motion panels in separate buckets.
    // Preserve the exact sleeve cuff rows of the loungewear. The two
    // layers only have millimetres of clearance when the wrist turns.
    const denseScale=tri.length>240000?175:tri.length>120000?201:0
    const groups=new Map()
    const torso=[],sleeves=[]
    const index=i=>{
        if(dense[i]===-1){
            if(denseScale&&!(a.panel?.[i]===3&&a.position[3*i+1]>1.03)&&!(kind==='home'&&a.panel?.[i]===2&&a.position[3*i+1]<.807)){
               const p=a.position
               const k=(a.panel?.[i]||0)*33554432+Math.floor(p[3*i]*denseScale+.5)*65536+
                   Math.floor(p[3*i+1]*denseScale+.5)*128+Math.floor(p[3*i+2]*denseScale+.5)
               const group=groups.get(k)
               if(group!==undefined)return dense[i]=group
               groups.set(k,rows.length)
            }
            dense[i]=rows.length;rows.push(i)
        }
        return dense[i]
    }
    const x=i=>a.position[i*3]
    const y=i=>a.position[i*3+1]
    for(let k=0;k<tri.length;k+=3){
        const i=tri[k],j=tri[k+1],l=tri[k+2]
        const p=a.panel
        if(kind==='uniform'&&(!p||p[i]<1||p[i]>3))continue
        const hasPanel=p&&(p[i]===1||p[i]===2||p[i]===3||p[j]===1||p[j]===2||p[j]===3||p[l]===1||p[l]===2||p[l]===3)
        const isArm=hasPanel?((p[i]===2)+(p[j]===2)+(p[l]===2))>1:
            (kind!=='hands'&&Math.abs(x(i)+x(j)+x(l)-.00996)>.45)
        if(kind==='hands'&&y(i)>.91)continue
        if(kind!=='hands'&&!isArm&&Math.max(y(i),y(j),y(l))<.726)continue
        const f=index(i)*3,g=index(j)*3,h=index(l)*3
        if(f===g||f===h||g===h)continue
        const dst=isArm?sleeves:torso
        dst.push(f,g,h)
        // The armhole attaches to both depth layers. A nearly edge-on
        // seam must not look like an open route behind the sleeve.
        if(hasPanel&&(p[i]===2||p[j]===2||p[l]===2)&&!(p[i]===2&&p[j]===2&&p[l]===2)){
            const seam=isArm?torso:sleeves
            seam.push(f,g,h)
        }
    }
    a.watch=kind!=='hands'
    return {points:makeCloud(a,rows),body:new Int32Array(torso),arms:new Int32Array(sleeves),
        hint:kind==='hands'?makeCloud(a,rows.filter((v,i)=>i%23===0)):null}
}
// At every point of the actor's chest plane, collect the first and last
// surfaces facing the viewer. Keep the sleeve separate, so the hair may
// stay in the gap behind a bent forearm rather than jumping through it.
function coverField(){
    const handNear=new Float32Array(cells),handFar=new Float32Array(cells)
    const back=new Float32Array(cells),front=new Float32Array(cells),lo=new Float32Array(cells),hi=new Float32Array(cells)
    function draw(v,t,L,H){
        for(let n=0;n<t.length;n+=3){
            const a=t[n],b=t[n+1],c=t[n+2]
            const ax=v[a]*scale+midX-.5,bx=v[b]*scale+midX-.5,cx=v[c]*scale+midX-.5
            const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),right=Math.min(stride-1,Math.floor(Math.max(ax,bx,cx)))
            if(right<left)continue
            const ay=(v[a+1]-low)*scale-.5,by=(v[b+1]-low)*scale-.5,cy=(v[c+1]-low)*scale-.5
            const top=Math.max(0,Math.ceil(Math.min(ay,by,cy))),bottom=Math.min(height-1,Math.floor(Math.max(ay,by,cy)))
            if(bottom<top)continue
            const ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay
            const det=ux*vy-uy*vx
            if(Math.abs(det)<.00001)continue
            const au=vy/det,bu=-vx/det,av=-uy/det,bv=ux/det
            const az=v[a+2],uz=v[b+2]-az,vz=v[c+2]-az
            for(let y=top;y<=bottom;y++){
                const base=y*stride
                let u=(left-ax)*au+(y-ay)*bu,w=(left-ax)*av+(y-ay)*bv
                for(let x=left;x<=right;x++,u+=au,w+=av){
                    if(u<-.000001||w<-.000001||u+w>1.000001)continue
                    const h=base+x,z=az+u*uz+w*vz
                    if(L[h]>z)L[h]=z
                    if(H[h]<z)H[h]=z
                }
            }
        }
    }
    const overhead=new Float32Array(2),cuff=new Float32Array(2),clasp=new Float32Array(2),reach=new Float32Array(2),line=new Float32Array(2),palm=new Float32Array(2),squeeze=new Float32Array(2),brush=new Float32Array(2)
    // Elevation and closeness in the head frame, independent of clip names.
    function readPressure(out,p,indices,m,id,wrist){
        out.fill(0)
        const n=indices?indices.length:p.length
        for(let r=0;r<n;r+=indices?65:33){
            const i=indices?indices[r]:r
            const a=p[i]-m[id+12],b=p[i+1]-m[id+13],c=p[i+2]-m[id+14]
            const y=m[id+4]*a+m[id+5]*b+m[id+6]*c
            if(y<1168)continue
            const x=m[id]*a+m[id+1]*b+m[id+2]*c-3.32
            const z=m[id+8]*a+m[id+9]*b+m[id+10]*c
            const side=x>0?0:1
            const d=Math.abs(x)
            const q=wrist?ease(1172,1225,y)*ease(45,69,d)*ease(135,95,d)*ease(121,66,Math.abs(z)):
                ease(1168,1228,y)*ease(56,85,d)*ease(186,119,d)*ease(127,74,Math.abs(z))
            out[side]=Math.max(out[side],q)
        }
        out[0]=ease(.13,.92,out[0]);out[1]=ease(.13,.92,out[1])
    }
    const paint=(cover,m,hands,head)=>{
        brush.fill(0)
        handNear.fill(1e4);handFar.fill(-1e4)
        if(hands){
            const probe=hands.hint.skinning(m)
            let near=false
            for(let j=0;j<probe.length;j+=3){
                if(Math.abs(probe[j])<211&&probe[j+1]>845&&probe[j+1]<1365&&probe[j+2]<261&&probe[j+2]>-83){near=true;break}
            }
            palm.fill(0)
            if(near){
                const ps=hands.points.skinning(m)
                draw(ps,hands.body,handNear,handFar)
                readPressure(brush,ps,null,m,head*16,true)
                for(let j=0;j<ps.length;j+=15){
                    const x=ps[j]-3.32,y=ps[j+1],z=ps[j+2]
                    if(y<998||y>1122||z<82||z>142)continue
                    const k=hands.points.bind[j]>0?0:1
                    const u=ease(0,30,(k?-1:1)*x)*ease(183,138,(k?-1:1)*x)*ease(998,1030,y)*ease(1122,1092,y)*ease(82,98,z)*ease(142,113,z)
                    if(u>palm[k])palm[k]=u
                }
            }
        }
        back.fill(1e4);front.fill(-1e4);lo.fill(1e4);hi.fill(-1e4)
        const p=cover.points.skinning(m)
        draw(p,cover.body,back,front);draw(p,cover.arms,lo,hi)
        readPressure(squeeze,p,cover.arms,m,head*16,false)
        // Identify a sleeve approaching the front locks. Maintain the
        // current route so a lock stays either over the cuff or against
        // the chest while an elbow moves across the body.
        for(let k=0;k<2;k++){
            let pressure=0
            for(let x=62;x<=132;x+=7)for(let y=891;y<=1074;y+=12){
                const i=col(3.32+(k?-x:x))+row(y)*stride
                const q=ease(68,112,hi[i])*ease(205,152,lo[i])*ease(135,96,x)*ease(891,928,y)*ease(1090,1047,y)
                if(q>pressure)pressure=q
            }
            line[k]=pressure
        }
    }
    return {paint,back,front,lo,hi,handNear,handFar,palm,squeeze,brush,line,reach,clasp,cuff,overhead}
}
export {stride,height,scale,midX,clamp,ease,col,row,makeCloud,coverMesh,coverField}
