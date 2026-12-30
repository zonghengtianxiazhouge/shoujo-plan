import {clamp,ease,col,row,height,stride,scale,makeCloud} from "./hair-grid.mjs"

// A thin strand in a sleeve crease may be fully head-weighted. Moving the
// head in that case would move eyes and skin. Apply a reversible contact
// displacement to the strand surface only, on the posed rig.
export function surfaceFlex(mesh,a,field,bones,wisp){
    if(!mesh?.geometry?.attributes.position||!a)return null
    const geo=mesh.geometry,position=geo.attributes.position
    const source=position.array
    const active=new Set(a.index)
    const rows=[],groups=[],caps=[],aliases=[],weld=new Map()
    const isHair=bones.map(b=>/^(hair|tip|fall)/.test(b.name))
    const pick=new Int32Array(a.position.length/3).fill(-1)
    const cls=new Int16Array(pick.length).fill(-1)
    // Each tube is a separate connected surface. Forehead bangs are above
    // the pressure zone, and the contact envelope fades out at the root.
    if(wisp){
        let tag=0
        for(let n=0;n<a.index.length;n+=3){
           const i=a.index[n],j=a.index[n+1],k=a.index[n+2]
           let id=Math.max(cls[i],cls[j],cls[k])
           if(id<0)id=tag++
           cls[i]=cls[j]=cls[k]=id
        }
    }
    // Contiguous spans of the two long hair regions in the UV-split 05
    // head part. Computed once from the connected surfaces of the 08 asset.
    // Do not include even one neck, ear, skin or clothing vertex.
    const branch=new Int8Array(pick.length)
    if(!wisp){
        if(pick.length!==11375)return null
        const frontRows=[
            0,35,38,66,71,74,440,445,1186,1226,1231,1257,1328,1346,1456,1481,2114,2142,2170,2401,2443,2507,2542,
            2561,2563,2564,2974,2983,2986,2987,2989,2992,3402,3403,3572,3623,3625,3654,3674,3676,3688,3690,4087,
            4097,4111,4122,4190,4191,7077,7111,7151,7371,7423,7487,7517,7538,8029,8060,8061,8112,8148,8174,8238,
            8244,8248,8250,8259,8263,8269,8270,8321,8323,8331,8332,8333,8340,8341,8342,8519,8521,8740,8744,8748,
            8760
        ]
        const rearRows=[
            414,415,608,624,777,1106,1115,1151,1491,1498,1569,1575,1783,2059,2065,2074,2075,2080,2081,2099,3441,
            3443,3445,3446,3489,3490,4334,4348,4356,4359,4505,4506,4507,4509,5158,6526,6558,6575,6576,6580,6581,
            6583,6584,6586,6594,6609,6618,6647,6673,6680,6686,6691,6693,6713,6748,6751,6759,6760,6765,6767,6778,
            6847,6868,6898,8206,8208,8414,8420,8544,8548,8691,8692,8986,8989,8990,8992,9445,10715,10753,10754,
            10755,10762,10763,10781,10791,10797,10798,10847,10851,10857,10859,10943,10948,10950,10952,10958,10964,
            11023,11028,11030,11032,11034,11059,11064
        ]
        for(let j=0;j<frontRows.length;j+=2)branch.fill(1,frontRows[j],frontRows[j+1])
        for(let j=0;j<rearRows.length;j+=2)branch.fill(3,rearRows[j],rearRows[j+1])
        // Temple flyaways have separate UV islands and bend independently.
        const shortRows=[
            [245,257,393,396,2774,2822,2838,2842,2864,2868,2870,2874,2876,2878,3207,3229,3249,3253,3328,3330,3342,
            3344,3348,3350,3360,3361,3364,3368],[229,245,2694,2774,2992,2998],[377,393,3253,3265,3304,3326,3368,
            3376,3380,3386,3392,3396,6609,6618,6647,6657],[269,299,316,332,359,360,2878,2909,2950,2974,2998,3011,
            3012,3014,3042,3070,3082,3093,3103,3104,3112,3114,3118,3120,3170,3174,3183,3185],[360,377,3070,3082,
            3093,3103,3104,3110,3229,3249,3265,3304,3326,3328,3330,3342],[299,316,2617,2626,2639,2667,2909,2950,
            3155,3170],[420,437,2607,2609,2612,2614,2627,2634,2636,2639,2688,2690,2691,2692,3492,3562,3567,3569],
            [445,460,3196,3197,3654,3674,3676,3688,4097,4111,4122,4131,4145,4147,4159,4162,4171,4173],[1441,1456,
            8112,8148,8216,8222,8229,8233,8244,8248,8263,8267,8270,8272,8323,8325,8343,8344,8349,8354,8362,8364],
            [1366,1386,1387,1388,1391,1392,1501,1521,1689,1691,1692,1693,1694,1695,7538,7632,7643,7644,7645,7651,
            8250,8259,8267,8269,8274,8321,8326,8331,8710,8736,8737,8738,8744,8748,8761,8768,8776,8782],[1608,1625,
            1706,1707,8521,8533,8813,8833,8837,8841,8842,8844,8848,8866,8868,8889,8891,8900,8934,8940]
        ]
        for(let n=0;n<shortRows.length;n++){
            const span=shortRows[n]
            for(let j=0;j<span.length;j+=2)branch.fill(5+n,span[j],span[j+1])
        }
        for(let i=0;i<branch.length;i++)if(branch[i]){
            for(let j=i*4;j<i*4+4;j++){
               const id=a.slot[j]
               if(a.weight[j]>.00001&&bones[id].name!=='head'&&!isHair[id])return null
            }
        }
    }
    for(const i of active){
        const x=source[i*3]*1000-3.32,y=source[i*3+1]*1000,z=source[i*3+2]*1000
        let group,cap
        if(wisp){
            if(y>1429||z>84)continue
            group=cls[i]
            cap=94*ease(1429,1370,y)
        }else{
            if(!branch[i]||y>1380||y<785)continue
            const front=branch[i]===1
            group=branch[i]>=5?branch[i]:branch[i]+(x>0?0:1)
            cap=branch[i]>=5?(branch[i]===5?85*ease(1292,1251,y):(branch[i]===6?72+6*ease(1237,1216,y):59)*ease(1286,1242,y)):(front?32*ease(1271,1230,y):82*ease(1380,1300,y))
        }
        if(cap<.001)continue
        if(!wisp){
            const id=group+'/'+x+'/'+y+'/'+z
            if(weld.has(id)){
                const j=weld.get(id)
                pick[i]=j;aliases.push(3*rows[j],3*i)
                continue
            }
            weld.set(id,rows.length)
        }
        pick[i]=rows.length;rows.push(i);groups.push(group);caps.push(cap)
    }
    if(!rows.length)return null
    const cloud=makeCloud(a,rows),count=rows.length
    const virtual=[],links=new Set()
    const points=Array.from(cloud.bind)
    const add=(x,y,w)=>{
        virtual.push(3*x,3*y,w)
        groups.push(groups[x]);caps.push((1-w)*caps[x]+w*caps[y])
        for(let j=0;j<3;j++)points.push((1-w)*points[x*3+j]+w*points[y*3+j])
    }
    for(let i=0;i<a.index.length;i+=3)for(let j=0;j<3;j++){
        const x=pick[a.index[i+j]],y=pick[a.index[i+(j+1)%3]]
        if(x<0||y<0||x===y||groups[x]!==groups[y])continue
        const k=Math.min(x,y)*count+Math.max(x,y)
        if(links.has(k))continue
        links.add(k)
        const d=Math.hypot(points[3*x]-points[3*y],points[3*x+1]-points[3*y+1],points[3*x+2]-points[3*y+2])
        const resolution=wisp?15:10.4
        const n=Math.min(4,Math.ceil(d/resolution))
        for(let l=1;l<n;l++)add(x,y,l/n)
    }
    const coarse=groups.length
    // Refine the front-lock edges where the pajama cuff crosses the upper forearm.
    if(!wisp){
        const seen=new Set()
        for(let i=0;i<a.index.length;i+=3)for(let c=0;c<3;c++){
            const x=pick[a.index[i+c]],y=pick[a.index[i+(c+1)%3]]
            if(x<0||y<0||groups[x]!==2||groups[y]!==2||x===y)continue
            const k=Math.min(x,y)*count+Math.max(x,y)
            if(seen.has(k))continue
            seen.add(k)
            if(Math.abs(points[3*x+1]-1030)>23&&Math.abs(points[3*y+1]-1030)>23)continue
            const d=Math.hypot(points[3*x]-points[3*y],points[3*x+1]-points[3*y+1],points[3*x+2]-points[3*y+2])
            const n=Math.ceil(d/2.2)
            for(let j=1;j<n;j++)add(x,y,j/n)
        }
    }
    const withSleeve=groups.length
    // The raised pajama piping can enter the interior of the broad nape
    // triangles without touching their corners. Sample those spans only.
    if(!wisp)for(let i=0;i<a.index.length;i+=3){
        const x=pick[a.index[i]],y=pick[a.index[i+1]],z=pick[a.index[i+2]]
        if(x<0||y<0||z<0||groups[x]!==groups[y]||groups[x]!==groups[z])continue
        if(groups[x]!==3&&groups[x]!==4)continue
        if(![x,y,z].every(k=>points[3*k+1]>1180&&points[3*k+1]<1237&&points[3*k+2]<4&&points[3*k+2]>-65&&Math.abs(points[3*k])<74))continue
        const d=(l,r)=>Math.hypot(points[3*l]-points[3*r],points[3*l+1]-points[3*r+1],points[3*l+2]-points[3*r+2])
        const span=Math.max(d(x,y),d(y,z),d(x,z))
        if(span<34)continue
        const n=Math.ceil(span/4)
        for(let u=1;u<n;u++){
            const j=groups.length
            add(x,y,u/n)
            add(x,z,u/n)
            for(let v=1;v<u;v++)add(j,j+1,v/u)
            if(u>1)add(y,z,u/n)
        }
    }
    const mix=Float32Array.from(virtual),base=Float32Array.from(points),cap=Float32Array.from(caps),ids=Uint16Array.from(groups)
    // Keep the arc across the nape when the chest pitches forward. This
    // profile bridges the two guide segments. The inner collar edge stays fixed.
    const seat=Float32Array.from(ids,(id,j)=>{
        const Y=base[3*j+1],Z=base[3*j+2]
        if(!(wisp?Z<0:id===3||id===4))return 0
        return ease(1202,1062,Y)*ease(-56,-108,Z)*(4+11*ease(987,1043,Y)+5*Math.exp(-(((Y-1044)/27)**2)))
    })
    const total=ids.length,prior=new Float32Array(total*3),disp=new Float32Array(total*3)
    const p=new Float32Array(total*3)
    const {front,back,lo,hi,handNear,handFar}=field
    const margin=wisp?4.2:4.3
    const eps=1.2
    let peak=0,busy=0,applied=false
    const edges=Int32Array.from(aliases)
    function join(){
        for(let n=0;n<edges.length;n+=2){
            const i=edges[n],j=edges[n+1]
            source[j]=source[i];source[j+1]=source[i+1];source[j+2]=source[i+2]
        }
    }
    const undo=()=>{
        if(!applied)return
        for(let j=0;j<count;j++){
            const i=rows[j]*3,k=j*3
            if(!prior[k]&&!prior[k+1]&&!prior[k+2])continue
            source[i]=original[k];source[i+1]=original[k+1];source[i+2]=original[k+2]
        }
        join();position.needsUpdate=true;applied=false
    }
    const original=new Float32Array(count*3)
    for(let j=0;j<count;j++)for(let d=0;d<3;d++)original[3*j+d]=source[3*rows[j]+d]
    const reset=()=>{undo();prior.fill(0);applied=false;peak=busy=0}
    // Return the shortest allowed distance on a ray through the chest
    // frame. The sleeve and hand remain distinct even when overlapping.
    let behind=false,aboveShoulder=false
    function lift(k,z,gap,hand=false){
        const a=back[k]-gap,b=(behind&&back[k]<500&&front[k]>z-20)?500:front[k]+gap,c=lo[k]-gap,d=(aboveShoulder&&lo[k]<500&&hi[k]>z-20)?500:hi[k]+gap,e=hand?handNear[k]-gap:1e4,f=hand?handFar[k]+gap:-1e4
        let above=z,below=z
        for(let n=0;n<3;n++){
            let changed=false
            if(above>a&&above<b){above=b;changed=true}
            if(above>c&&above<d){above=d;changed=true}
            if(above>e&&above<f){above=f;changed=true}
            if(below>a&&below<b){below=a;changed=true}
            if(below>c&&below<d){below=c;changed=true}
            if(below>e&&below<f){below=e;changed=true}
            if(!changed)break
        }
        return above-z<z-below?above-z:below-z
    }
    // Seek the nearest smooth escape along the side of the sleeve instead
    // of projecting all contacts straight through the chest plane.
    const dx=[],dy=[],weight=[]
    const offsets=[]
    for(let y=-10;y<=10;y++)for(let x=-10;x<=10;x++){
        const r=x*x+y*y
        if(r<=100)offsets.push([r,x,y])
    }
    offsets.sort((a,b)=>a[0]-b[0])
    for(const [r,x,y] of offsets){dx.push(x);dy.push(y);weight.push(r/(scale*scale))}
    const write=(m,v)=>{
        let any=false
        for(let j=0;j<count;j++){
            const k=j*3,x=v[k],y=v[k+1],z=v[k+2]
            if(!x&&!y&&!z)continue
            any=true
            const offset=rows[j]*4
            let a0=0,a1=0,a2=0,b0=0,b1=0,b2=0,c0=0,c1=0,c2=0
            for(let t=offset;t<offset+4;t++){
                const u=a.weight[t];if(!u)continue
                const i=16*a.slot[t]
                a0+=u*m[i];a1+=u*m[i+1];a2+=u*m[i+2]
                b0+=u*m[i+4];b1+=u*m[i+5];b2+=u*m[i+6]
                c0+=u*m[i+8];c1+=u*m[i+9];c2+=u*m[i+10]
            }
            const det=a0*(b1*c2-b2*c1)+a1*(b2*c0-b0*c2)+a2*(b0*c1-b1*c0)
            if(Math.abs(det)<.22)continue
            const u=.001/det,i=3*rows[j]
            source[i]=original[k]+u*(x*(b1*c2-b2*c1)+y*(b2*c0-b0*c2)+z*(b0*c1-b1*c0))
            source[i+1]=original[k+1]+u*(x*(c1*a2-c2*a1)+y*(c2*a0-c0*a2)+z*(c0*a1-c1*a0))
            source[i+2]=original[k+2]+u*(x*(a1*b2-a2*b1)+y*(a2*b0-a0*b2)+z*(a0*b1-a1*b0))
        }
        if(any){join();position.needsUpdate=true}
        applied=any
    }
    const head=bones.findIndex(b=>b.name==='head')*16
    const jaw=new Float32Array(2)
    const arm=new Float32Array(2),hand=new Float32Array(2)
    function apply(m,h,snap){
        const total=field.nape ? ids.length : field.edge ? withSleeve : coarse
        const posed=cloud.skinning(m)
        p.set(posed)
        for(let j=0,k=posed.length;k<3*total;j+=3,k+=3){
            const x=mix[j],y=mix[j+1],w=mix[j+2]
            for(let d=0;d<3;d++)p[k+d]=(1-w)*p[x+d]+w*p[y+d]
        }
        const residual=!snap&&peak>.02
        if(!residual)disp.fill(0)
        else {
            const fade=Math.exp(-h*12)
            for(let i=0;i<total*3;i++)disp[i]=Math.abs(prior[i])<.02?0:prior[i]*fade
        }
        busy=0;peak=0
        // Keep the two short pointed pieces below the chin when the head
        // turns into them. Compute clearance from skinned edge samples.
        jaw.fill(0)
        const u=head
        if(!wisp)for(let j=0;j<total;j++){
            if(ids[j]!==12&&ids[j]!==13)continue
            const k=j*3
            const a=p[k]-m[u+12],b=p[k+1]-m[u+13],c=p[k+2]-m[u+14]
            const x=m[u]*a+m[u+1]*b+m[u+2]*c-3.32
            const y=m[u+4]*a+m[u+5]*b+m[u+6]*c
            const z=m[u+8]*a+m[u+9]*b+m[u+10]*c
            if(Math.abs(x)>43||y<1178||y>1227||z<76||z>137)continue
            const delta=clamp(y-1177-.32*Math.abs(x),0,19)*ease(43,28,Math.abs(x))*ease(76,88,z)*ease(137,122,z)
            jaw[ids[j]-12]=Math.max(jaw[ids[j]-12],delta)
        }
        for(let j=0;j<2;j++){
            const response=snap?1:1-Math.exp(-h*24)
            arm[j]+=(field.squeeze[j]-arm[j])*response
            hand[j]+=(field.brush[j]-hand[j])*response
        }
        const pre=(field.lean>.001||jaw[0]||jaw[1]||arm[0]>.001||arm[1]>.001||hand[0]>.001||hand[1]>.001)
        if(pre)for(let j=0;j<total;j++){
            const k=j*3
            const X=base[k]-3.32,Y=base[k+1],Z=base[k+2]
            if(Y>1428)continue
            if(field.lean>.001&&seat[j]){
                const sag=field.lean*seat[j]
                disp[k+2]+=(sag-disp[k+2])*(snap?1:.76)
            }
            if(Y<1030)continue
            const s=X>0?1:-1,side=s>0?0:1
            let dx=0,dy=0,dz=0
            if(!wisp&&(ids[j]===12||ids[j]===13)){
                dy=-jaw[ids[j]-12]*ease(1238,1198,Y)
            }
            const press=arm[side],high=press*field.overhead[side],both=high*arm[1-side]
            if((wisp||ids[j]===3||ids[j]===4)&&high>.005){
                const area=ease(1030,1184,Y)*ease(1430,1349,Y)*ease(78,118,Math.abs(X))
                const pressure=(high+.12*both)*area
                dx-=s*pressure*clamp(Math.abs(X)-(wisp?64:72),0,92)
                dz-=pressure*(21*ease(-112,-58,Z)+12*ease(1300,1210,Y))
            }
            if(!wisp&&both>.01&&ids[j]>=5){
                const sideward=both*ease(1135,1185,Y)*ease(1275,1240,Y)*ease(88,132,Math.abs(X))
                dz-=sideward*18*ease(87,27,Z)
                dx-=s*sideward*8
            }
            if(!wisp&&both>.01&&(ids[j]>=5||ids[j]<3)){
                const pressure=both*ease(1070,1180,Y)*ease(1292,1240,Y)*ease(68,96,Math.abs(X))
                dx-=s*pressure*clamp(Math.abs(X)-68,0,15)
                dz-=pressure*5
            }
            if(!wisp&&ids[j]===14&&press>.05){
                dx+=10*press*ease(1270,1239,Y)
                dy+=11*press*ease(1270,1239,Y)
                dz+=8*press*ease(1270,1239,Y)
            }
            if(!wisp&&ids[j]>=5&&press>.001){
                dx-=s*clamp(Math.abs(X)-91,0,58)*press*ease(1286,1238,Y)
                dz-=3*press*ease(1286,1232,Y)*ease(93,130,Math.abs(X))
            }
            if(!wisp&&hand[side]>.001&&ids[j]<5){
                const r=hand[side]*ease(1105,1189,Y)*ease(1270,1236,Y)
                dx-=s*r*clamp(Math.abs(X)-69,0,16)
                dz-=r*ease(0,58,Z)*11
            }
            if(!dx&&!dy&&!dz)continue
            const tx=m[u]*dx+m[u+4]*dy+m[u+8]*dz,ty=m[u+1]*dx+m[u+5]*dy+m[u+9]*dz,tz=m[u+2]*dx+m[u+6]*dy+m[u+10]*dz
            const r=snap?1:.68
            disp[k]+=r*(tx-disp[k]);disp[k+1]+=r*(ty-disp[k+1]);disp[k+2]+=r*(tz-disp[k+2])
        }
        for(let it=0;it<9;it++){
            let need=.01,center=-1,cx=0,cy=0,cz=0
            for(let j=0;j<total;j++){
                const k=j*3,x=col(p[k]+disp[k]),y=row(p[k+1]+disp[k+1]),z=p[k+2]+disp[k+2]
                if(x<1||x>=stride-1||y<1||y>=height-1)continue
                const i=y*stride+x
                if((z<back[i]-margin||z>front[i]+margin)&&(z<lo[i]-margin||z>hi[i]+margin)&&(z<handNear[i]-margin||z>handFar[i]+margin))continue
                behind=wisp&&base[k+2]<0||!wisp&&(ids[j]===3||ids[j]===4)
                aboveShoulder=wisp&&base[k+1]>1165&&base[k+2]<0&&z<50
                const useHand=!wisp&&ids[j]>=5&&ids[j]!==14&&Math.abs(base[k]-3.32)>100
                const depth=Math.abs(lift(i,z,margin,useHand))
                if(depth<=need)continue
                const length=disp[k]**2+disp[k+1]**2+disp[k+2]**2
                if(length>(cap[j]-.25)**2)continue
                let best=2304,X=0,Y=0,Z=0
                for(let m=0;m<dx.length&&weight[m]<best;m++){
                    const xx=x+dx[m],yy=y+dy[m]
                    if(xx<1||xx>=stride-1||yy<1||yy>=height-1)continue
                    const b=yy*stride+xx
                    const v=lift(b,z,margin+eps,useHand)
                    const anchor=disp[k]*dx[m]/scale+disp[k+1]*dy[m]/scale+disp[k+2]*v
                    const cost=weight[m]+v*v+Math.max(0,-anchor)*2.3+
                       (aboveShoulder?Math.max(0,-dy[m])*12:0)
                    if(cost>=best)continue
                    // Leave room for the next ring. A one-cell crack is not a route.
                    const z2=z+v
                    if(Math.abs(lift(b-1,z2,1,useHand))>1||Math.abs(lift(b+1,z2,1,useHand))>1||Math.abs(lift(b-stride,z2,1,useHand))>1||Math.abs(lift(b+stride,z2,1,useHand))>1)continue
                    best=cost;X=dx[m]/scale;Y=dy[m]/scale;Z=v
                }
                if(best>=2303)continue
                const amount=Math.sqrt(best)
                if(amount<=need)continue
                need=amount;center=j;cx=X;cy=Y;cz=Z
            }
            if(center<0)break
            busy++
            const anchor=center*3
            const length=wisp?82:ids[center]>=5?74:62,range=1/(length*length)
            for(let j=0;j<total;j++){
                if(ids[j]!==ids[center])continue
                const k=j*3
                const dist=((base[k]-base[anchor])**2+(base[k+1]-base[anchor+1])**2+(base[k+2]-base[anchor+2])**2)*range
                if(dist>=1)continue
                const w=(1-dist)**2
                const x=disp[k]+w*cx,y=disp[k+1]+w*cy,z=disp[k+2]+w*cz
                const s=Math.min(1,cap[j]/Math.sqrt(x*x+y*y+z*z+.000001))
                disp[k]=x*s;disp[k+1]=y*s;disp[k+2]=z*s
            }
        }
        if(!busy&&!pre&&!residual){prior.fill(0);return}
        for(let j=0;j<count;j++){
            const k=j*3
            if(!wisp&&(ids[j]===12||ids[j]===13)&&jaw[ids[j]-12]>0){
                const target=-jaw[ids[j]-12]*ease(1238,1198,base[k+1])
                const delta=Math.min(0,target-m[u+4]*disp[k]-m[u+5]*disp[k+1]-m[u+6]*disp[k+2])
                disp[k]+=m[u+4]*delta;disp[k+1]+=m[u+5]*delta;disp[k+2]+=m[u+6]*delta
            }
            // The short tapered point rests on the cheek. A deep bend can
            // pin it between the sleeve and the face. Keep it just outside
            // the original cheek contour in the head joint's local frame.
            if(!wisp&&ids[j]===14&&base[k+2]>79&&arm[0]>.025){
                const a=p[k]+disp[k]-m[u+12],b=p[k+1]+disp[k+1]-m[u+13],c=p[k+2]+disp[k+2]-m[u+14]
                const x=m[u]*a+m[u+1]*b+m[u+2]*c-3.32
                const y=m[u+4]*a+m[u+5]*b+m[u+6]*c
                const z=m[u+8]*a+m[u+9]*b+m[u+10]*c
                const t=ease(.025,.55,arm[0])*ease(1199,1222,y)*ease(1286,1260,y)*ease(90,75,x)
                const d=t*clamp(110.5-.36*(x-60)+.09*(y-1240)-z,0,18)
                disp[k]+=d*(.44*m[u]+m[u+8]);disp[k+1]+=d*(.44*m[u+1]+m[u+9]);disp[k+2]+=d*(.44*m[u+2]+m[u+10])
            }
            if(!snap){
                const d0=disp[k]-prior[k],d1=disp[k+1]-prior[k+1],d2=disp[k+2]-prior[k+2]
                const amount=Math.min(1,420*h/Math.sqrt(d0*d0+d1*d1+d2*d2+.000001))
                disp[k]=prior[k]+amount*d0;disp[k+1]=prior[k+1]+amount*d1;disp[k+2]=prior[k+2]+amount*d2
            }
            peak=Math.max(peak,disp[k]**2+disp[k+1]**2+disp[k+2]**2)
        }
        peak=Math.sqrt(peak)
        prior.set(disp)
        write(m,prior)
    }
    return {apply,reset,undo,freeze:m=>write(m,prior),all:cloud.all}
}
