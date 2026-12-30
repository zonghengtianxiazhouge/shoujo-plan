// Front and back hair guides, including probes on the longer edges of a lock.
import {clamp,ease,col,row,height,stride,makeCloud} from "./hair-grid.mjs"

function frontCloud(a,side,ix){
    const rows=[],seen=new Map(),cv=[],fv=[],tv=[],id=new Int32Array(a.position.length/3).fill(-1)
    const s=side>0?'L':'R'
    const collar=ix('hair.collar.'+s),lower=ix('hair.front.'+s+'.lower'),flow=ix('hair.flow.'+s),tip=ix('tip.'+s)
    for(let i=0;i<a.position.length/3;i++){
        if(a.position[i*3+1]>1.205)continue
        let u=0,v=0,w=0
        for(let j=i*4;j<i*4+4;j++){
            const t=a.slot[j],k=a.weight[j]
            if(t===collar)u+=k
            if(t===lower||t===flow)v+=k
            if(t===tip)w+=k
        }
        if(u+v+w<.1)continue
        const key=a.position[i*3]+'_'+a.position[i*3+1]+'_'+a.position[i*3+2]
        if(seen.has(key)){id[i]=seen.get(key);continue}
        id[i]=rows.length;seen.set(key,rows.length);rows.push(i);cv.push(u);fv.push(v);tv.push(w)
    }
    const base=makeCloud(a,rows),links=[]
    // Make long edge crossings visible to the probes, even when the
    // underlying braid narrows to a point at the tip.
    const used=new Set()
    for(let i=0;i<a.index.length;i+=3)for(let j=0;j<3;j++){
        const x=id[a.index[i+j]],y=id[a.index[i+(j+1)%3]]
        if(x<0||y<0||x>=y)continue
        const k=x*base.count+y
        if(used.has(k))continue
        used.add(k)
        const d=Math.hypot(...[0,1,2].map(q=>base.bind[3*x+q]-base.bind[3*y+q]))
        if(d<10.2)continue
        links.push(x*3,y*3)
        cv.push((cv[x]+cv[y])*.5);fv.push((fv[x]+fv[y])*.5);tv.push((tv[x]+tv[y])*.5)
    }
    const v=new Float32Array(cv.length*3)
    const edge=Int32Array.from(links)
    const mesh={all:base.all,count:cv.length,skinning:m=>{
        const p=base.skinning(m);v.set(p)
        for(let i=0,k=p.length;i<edge.length;i+=2,k+=3)for(let j=0;j<3;j++)v[k+j]=(p[edge[i]+j]+p[edge[i+1]+j])*.5
        return v
    }}
    const profiles=[
        [.31,.93,1.12],[.18,.65,1.2],[.63,1.,.61],[.63,1.06,1.16],[.99,.72,.37],[.15,1.,.52],[.67,1.12,1.05],[.1,.54,1.18],[.56,1,.31]
    ]
    const pack=f=>new Float32Array(cv.map((i,k)=>f[0]*cv[k]+f[1]*fv[k]+f[2]*tv[k]))
    return {mesh,x:pack([.38,.96,1.08]),profs:profiles.map(pack),profiles,
       c:new Float32Array(cv),f:new Float32Array(fv),t:new Float32Array(tv),side,keys:[collar,lower,tip],flow}
}
function rearCloud(a,ix){
    const rows=[],seen=new Set()
    const joints=['hair.mantle.L','hair.cascade.L','fall.L','hair.mantle.R','hair.cascade.R','fall.R','hair.back.upper'].map(ix)
    const weights=[]
    for(let i=0;i<a.position.length/3;i++){
        const k=i*3
        if(a.position[k+2]>-.001||a.position[k+1]>1.208)continue
        const h=joints.map(j=>{
           let sum=0
           for(let k=i*4;k<i*4+4;k++)if(a.slot[k]===j)sum+=a.weight[k]
           return sum
        })
        if(h.reduce((s,g)=>s+g)<.08)continue
        const key=a.position[k]+'_'+a.position[k+1]+'_'+a.position[k+2]
        if(seen.has(key))continue
        seen.add(key);rows.push(i)
        weights.push(...h)
    }
    const mesh=makeCloud(a,rows)
    // Long slanted faces are sparse at the collar edge. Contact probes at
    // their mid-points stay tied to the same two barycentric source points.
    const slots=new Map(rows.map((r,i)=>[r,i])),seenEdges=new Set(),support=[]
    for(let i=0;i<a.index.length;i+=3)for(let u=0;u<3;u++){
        let x=slots.get(a.index[i+u]),y=slots.get(a.index[i+(u+1)%3])
        if(x===undefined||y===undefined||x>y)continue
        const key=x*mesh.count+y
        if(seenEdges.has(key))continue
        seenEdges.add(key)
        const dist=Math.hypot(...[0,1,2].map(k=>mesh.bind[3*x+k]-mesh.bind[3*y+k]))
        if(dist<14)continue
        const steps=Math.min(5,Math.ceil(dist/15))
        for(let j=1;j<steps;j++){
            const k=j/steps
            support.push(3*x,3*y,k)
            for(let t=0;t<7;t++)weights.push(weights[7*x+t]*(1-k)+weights[7*y+t]*k)
        }
    }
    const v=new Float32Array(support.length+mesh.posed.length)
    const mix=Float32Array.from(support)
    const skinning=m=>{
        const p=mesh.skinning(m);v.set(p)
        for(let i=0;i<mix.length;i+=3){
            const x=mix[i],y=mix[i+1],k=mix[i+2]
            for(let j=0;j<3;j++)v[p.length+i+j]=p[x+j]*(1-k)+p[y+j]*k
        }
        return v
    }
    return {mesh:{all:mesh.all,count:v.length/3,skinning},joints,weights:new Float32Array(weights)}
}
function slideFront(cloud,field){
    const {mesh,c,f,t,side,profiles,profs}=cloud
    const n=mesh.count
    const {lo,hi,front,handNear,handFar}=field
    const zMin=new Float32Array(n)
    const low1=new Float32Array(n),high1=new Float32Array(n),low2=new Float32Array(n),high2=new Float32Array(n)
    const active=new Int32Array(n)
    const prev=[0,0,0,0,0,0],bestPose=[0,0,0,0,0,0]
    const curves=[
        [.38,.96,1.08],[.68,1.,1.07],[1.,1.,.89],[.23,.64,1.12],[.93,1.,.49],[.67,.99,.43],[1.,.49,.19],[.93,-.11,-.36],[.55,1.,.18],[1.02,.77,.64],[.8,1.16,1.03]
    ]
    const requested=new Float32Array(3)
    const radial=(a,b,d)=>.16*a*a+.44*b*b+.4*d*d
    const bend=(a,b,c)=>.13*(a-2*b+c)**2
    const place=(m,dt,cut,breeze,settle)=>{
        const p=mesh.skinning(m)
        if(cut)prev.fill(0)
        // The carry and page grips already set the side of contact from
        // the moving wrists. Do not let a small dt stiffen that preference.
        const inertia=cut ? 0 : field.carry ? .46 : field.turn&&side<0 ? .7 : Math.min(5,.075/Math.max(.012,dt))
        const inward=side<0 ? field.fold : 0
        const bowCost=field.carry&&side>0 ? 8 : side<0 ? 1500-1491*field.bridge : 1500
        const sweep=field.reach[side>0?0:1]*(1-settle)
        const pressure=field.palm[side>0?0:1]*(1-settle)
        const slide=field.line[side>0?0:1]*(1-settle)
        const hold=ease(.35,.81,field.clasp[side>0?0:1])*(1-settle)
        const cuff=field.cuff[side>0?0:1]*(1-settle)
        const against=ease(.14,.65,sweep+hold)
        const direction=1-2*against
        const aimA=.38*breeze+side*(10*settle+20*pressure+slide*7*direction+cuff*15-sweep*11-hold*12)
        const aimB=.96*breeze+side*(38*settle+29*pressure+slide*21*direction+cuff*30-sweep*20-hold*44)
        const aimD=1.08*breeze+side*(65*settle+12*pressure+slide*24*direction+cuff*50-sweep*20-hold*49)
        if(settle>0)for(let j=0;j<n;j++)p[j*3+1]+=settle*(14*f[j]+50*t[j])
        requested[0]=(inertia*prev[0]+aimA)/(1+inertia)
        requested[1]=(inertia*prev[1]+aimB)/(1+inertia)
        requested[2]=(inertia*prev[2]+aimD)/(1+inertia)
        let best=Infinity
        const measure=(A,B,D,all)=>{
            // Limit tip separation and keep the side of contact consistent
            // as the lifted forearm closes the gap to the chest.
            const cx=6200*Math.max(0,side*A-52,side*B-88,side*D-112)**2
                + 8500*Math.max(0,-side*A-54-36*hold*ease(95,126,-side*B))**2
                + cuff*1200*(Math.max(0,cuff*65-side*B)**2+Math.max(0,cuff*92-side*D)**2)
                + hold*130*(Math.max(0,side*B+hold*(53+34*inward))**2+Math.max(0,side*D+hold*(61+39*inward))**2)
                + sweep*6*Math.max(0,sweep*37+side*B)**2
                + radial(A-aimA,B-aimB,D-aimD)
                + pressure*3.9*Math.max(0,pressure*22-.55*side*A-.45*side*B)**2
                + inertia*radial(A-prev[0],B-prev[1],D-prev[2])+bend(A,B,D)
                + slide*(2+3998*against)*(Math.max(0,-side*B*direction-1)**2+Math.max(0,-side*D*direction-1)**2)
            if(cx>=best)return
            let total=0,inside=false
            for(let k=0;k<n;k++){
                const i=k*3,ix=col(p[i]+A*c[k]+B*f[k]+D*t[k]),iy=row(p[i+1]),z=p[i+2]
                if(ix<2||ix>=stride-2||iy<1||iy>=height-1)continue
                const off=iy*stride+ix,a=off-stride,b=off+stride
                const body=Math.max(front[off],front[off-1],front[off+1],front[a],front[b],front[off-2],front[off+2])-z+3.2
                const armH=Math.max(hi[off],hi[off-1],hi[off+1],hi[a],hi[b])-z+4.6
                const armL=Math.min(lo[off],lo[off-1],lo[off+1],lo[a],lo[b])-z-4.6
                const palmH=Math.max(handFar[off],handFar[off-1],handFar[off+1],handFar[a],handFar[b])-z+2.5
                const palmL=Math.min(handNear[off],handNear[off-1],handNear[off+1],handNear[a],handNear[b])-z-2.5
                if(body<-25&&(armH<-26||armL>95)&&(palmH<-26||palmL>95))continue
                if(body>0||(armH>0&&armL<0)||(palmH>0&&palmL<0))inside=true
                active[total++]=k;zMin[k]=body
                low1[k]=armL;high1[k]=armH;low2[k]=palmL;high2[k]=palmH
            }
            if(!inside){
                const score=cx+inertia*radial(prev[3],prev[4],prev[5])
                if(score<best){bestPose[0]=A;bestPose[1]=B;bestPose[2]=D;bestPose[3]=bestPose[4]=bestPose[5]=0;best=score}
                if(cut||(!prev[3]&&!prev[4]&&!prev[5]))return
            }
            const N=all?profiles.length:3
            for(let j=0;j<N;j++){
                const a=profs[j],prof=profiles[j],cp=prof[0],fp=prof[1],tp=prof[2]
                const mass=radial(cp,fp,tp)
                let floor=-19-26*hold
                for(let h=0;h<total;h++){
                    const k=active[h]
                    floor=Math.max(floor,zMin[k]/a[k])
                }
                if(floor>0&&cx+mass*floor*floor>=best)continue
                const target=(.16*prev[3]*cp+.44*prev[4]*fp+.4*prev[5]*tp)*inertia/(mass*(1+inertia))
                let above=Math.max(floor,target),below=above
                for(let h=0;h<5;h++){
                    let u=above,v=below
                    for(let e=0;e<total;e++){
                        const k=active[e],w=a[k]
                        const al=low1[k],ah=high1[k],pl=low2[k],ph=high2[k]
                        if(above*w>al&&above*w<ah)above=ah/w+.02
                        if(above*w>pl&&above*w<ph)above=ph/w+.02
                        if(below*w>al&&below*w<ah)below=al/w-.02
                        if(below*w>pl&&below*w<ph)below=pl/w-.02
                    }
                    if(u===above&&v===below)break
                }
                for(let k=0;k<2;k++){
                    const z=k?below:above
                    if(z<floor||(k&&above===below))continue
                    const l=cp*z,r=fp*z,s=tp*z
                    const delta=radial(l-prev[3],r-prev[4],s-prev[5])
                    const score=22000*Math.max(0,l-59,r-78,s-92)**2+bowCost*hold*Math.max(0,z-7)**2+cx+mass*z*z+inertia*delta+bend(l,r,s)+7*Math.max(0,l-51,r-67,s-84)**2
                    if(score<best){
                        bestPose[0]=A;bestPose[1]=B;bestPose[2]=D;bestPose[3]=l;bestPose[4]=r;bestPose[5]=s
                        best=score
                    }
                }
            }
        }
        measure(requested[0],requested[1],requested[2],true)
        if(best>1.6){
            measure(prev[0],prev[1],prev[2],true)
            measure(0,0,0,true)
            const tryIt=(d,w,all=true)=>measure(d*w[0],d*w[1],d*w[2],all)
            for(let p=0;p<curves.length;p++){
                if((p>=2&&best<49)||(p>=6&&best<4800))break
                const w=curves[p]
                for(let i=1;i<=(pressure>.2||best>13500?25:11);i++){
                    const d=i*5.55
                    tryIt(-d*side,w);tryIt(d*side,w)
                }
                if(p===0&&best<58)break
            }
            const L=bestPose[0],M=bestPose[1],R=bestPose[2]
            for(const d of [-4.2,-2.5,-1.,1.,2.5,4.2])measure(L+.52*d,M+d,R+d,true)
        }
        for(let j=0;j<6;j++)prev[j]=clamp(bestPose[j],j<3?-146:-40,j<3?146:j===3?59:j===4?78:92)
        return prev
    }
    return place
}
function slideBack(cloud,field){
    const {mesh,weights}=cloud
    const {lo,hi,back}=field
    const prev=new Float32Array(7),goal=new Float32Array(7)
    return (m,dt,cut)=>{
        const p=mesh.skinning(m)
        goal.fill(0)
        for(let n=0;n<mesh.count;n++){
            const x=col(p[n*3]),y=row(p[n*3+1]),z=p[n*3+2]
            if(x<=0||y<=0||x>=stride-1||y>=height-1)continue
            const i=y*stride+x,u=i-stride,v=i+stride
            const body=Math.min(back[i],back[i-1],back[i+1],back[u],back[v])
            const sleeve=Math.min(lo[i],lo[i-1],lo[i+1],lo[u],lo[v])
            const depth=z>hi[i]+12?body:Math.min(body,sleeve)
            const push=z-depth+3.6
            if(push<=0)continue
            let k=0
            for(let j=0;j<7;j++){
                let w=weights[7*n+j]
                k+=w*w
            }
            for(let j=0;j<7;j++){
                let w=weights[7*n+j]
                goal[j]=Math.max(goal[j],push*w/Math.max(.015,k))
            }
        }
        for(let i=0;i<7;i++){
            const target=clamp(goal[i],0,i===6?11:i%3===2?32:31)
            prev[i]=cut?target:Math.max(target,prev[i]*Math.exp(-dt*11.7))
        }
        return prev
    }
}

export {frontCloud,rearCloud,slideFront,slideBack}
