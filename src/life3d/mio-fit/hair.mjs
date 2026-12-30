/**
 * Mio 12. The motion mixer and the base drape own the unclipped pose.
 * Install once after split head / active outfits. Restore before posing,
 * then apply after sleeve, placket and active outfit morphs. clear on seeks.
 * Hair positions are temporary render deltas, never baked into the GLB.
 * Derives the cover from skinned wardrobe triangles in the chest frame. All animation
 * curves remain intact. Accessory dye, UVs and mesh visibility are never written here.
 * Measurements are in mm internally to avoid rounding off small contact intervals.
 */
import {Matrix4, Vector3} from "three"
import {clamp, ease, col, row, midX, height, stride, coverMesh, coverField} from "./hair-grid.mjs"
import {frontCloud, rearCloud, slideFront, slideBack} from "./hair-guides.mjs"
import {surfaceFlex} from "./hair-strands.mjs"

export function fitHair(root,main){
    const base=main.parent
    const edges=base.userData.hairGuides
    if(!edges?.length||edges.length%3)throw Error("澪的发束缺少接触边")
    const {bones,boneInverses}=main.skeleton
    const index=name=>{
        const k=bones.findIndex(node=>node.name===name||node.name===name.replaceAll('.',''))
        if(k<0)throw Error('Hair control missing: '+name)
        return k
    }
    const from=mesh=>{
        const a=mesh.geometry.attributes
        if(!a.position||!a.skinWeight||!a.skinIndex)throw Error('Hair contact layer requires skinned positions on '+mesh.name)
        const j=a.skinIndex.array,w=a.skinWeight.array
        let weight=w
        if(a.skinWeight.normalized){
            weight=new Float32Array(a.skinWeight.count*4)
            for(let i=0;i<weight.length;i++)weight[i]=a.skinWeight.getComponent(i>>2,i&3)
        }
        return {positionAttr:a.position,position:a.position.array,weight,slot:j,
            morphs:mesh.geometry.morphAttributes?.position,magnitudes:mesh.morphTargetInfluences,relative:mesh.geometry.morphTargetsRelative,
            panel:(a._mio_panel||a._MIO_PANEL)?.array,index:mesh.geometry.index?.array||Uint32Array.from({length:a.position.count},(_,i)=>i)}
    }
    // The rendered cardigan no longer contains hair faces. Probe long edges
    // in the order of the full source mesh, before cutting the UV seams.
    const source={...from(main),index:edges}
    if(!source.panel)throw Error('Mio 07 expected the garment panel attribute')
    const mainCover=coverMesh(from(main))
    const wrists=base.children.find(m=>m.geometry?.attributes.position.count===9587)
    const hands=wrists?coverMesh(from(wrists),'hands'):null
    const alternatives=new WeakMap()
    const field=coverField()
    const front=[frontCloud(source,1,index),frontCloud(source,-1,index)]
    const rear=rearCloud(source,index)
    const movers=front.map(cloud=>slideFront(cloud,field))
    const rearMover=slideBack(rear,field)
    const used=new Set([...mainCover.points.all,...front[0].mesh.all,...front[1].mesh.all,...rear.mesh.all])
    const chest=index('chest'),head=index('head')
    used.add(chest);used.add(head);if(hands)for(const k of hands.points.all)used.add(k)
    const flex=[]
    for(const [name,wisp]of [['Mio05_Head',false],['M02_Hair',true]]){
        const part=root.getObjectByName(name)
        if(!part?.isSkinnedMesh||part.skeleton!==main.skeleton)throw Error('澪的发束骨架不匹配 '+name)
        const zone=surfaceFlex(part,from(part),field,bones,wisp)
        if(!zone)throw Error('澪的发束分区不匹配 '+name)
        for(const i of zone.all)used.add(i)
        flex.push(zone)
    }
    const elbows=['forearm.L','forearm.R'].map(index)
    const wristsGuide=['hand.L','hand.R'].map(index)
    for(const i of [...elbows,...wristsGuide])used.add(i)
    const local=new Float32Array(bones.length*16)
    const chestWorld=new Matrix4(),toChest=new Matrix4(),scratch=new Matrix4()
    const controls={}
    const memory=[]
    const upper=index("hair.back.upper"),lowerBack=index("hair.back.lower")
    used.add(lowerBack)
    for(const i of [...front[0].keys,...front[1].keys,...rear.joints,lowerBack]){
        const joint=bones[i]
        const anchor={joint,v:joint.position.clone(),q:new Matrix4(),last:new Vector3(),orient:joint.quaternion.clone(),keep:joint.quaternion.clone()}
        controls[i]=anchor;memory.push(anchor)
    }
    let frame=false,valid=false
    const flow=front.map(()=>({x:0,v:0,last:0}))
    const reset=()=>{
        for(const f of flex)f.undo()
        if(frame)for(const key of memory){key.joint.position.copy(key.v);key.joint.quaternion.copy(key.orient)}
        frame=false
    }
    const clear=()=>{reset();valid=false;for(const f of flex)f.reset();for(const q of flow)q.x=q.v=q.last=0}
    // Cache only assembled outfits. The fit pass supplies its actual top, so
    // a hidden garment or another character cannot enter the contact field.
    function forLayer(top){
        if(top===main)return mainCover
        const cached=alternatives.get(top)
        if(cached)return cached
        const home=top.name==='Mio10_Top'
        const trims=home?['Mio10_CollarBase','Mio10_Notions','Mio10_Inset']:['Training_Details']
        const parts=[top,...trims.map(name=>top.parent.getObjectByName(name))]
        const packs=parts.map(m=>coverMesh(from(m),home?'home':'training'))
        for(const c of packs)for(const i of c.points.all)used.add(i)
        const cover=joinMeshes(packs)
        alternatives.set(top,cover)
        return cover
    }
    function joinMeshes(packs){
        const vertices=packs.reduce((n,p)=>n+p.points.count*3,0)
        const pos=new Float32Array(vertices)
        const body=[],arms=[]
        let start=0
        for(const p of packs){
            for(const i of p.body)body.push(i+start)
            for(const i of p.arms)arms.push(i+start)
            start+=p.points.count*3
        }
        const skinning=m=>{
            let at=0
            for(const p of packs){const v=p.points.skinning(m);pos.set(v,at);at+=v.length}
            return pos
        }
        return {points:{skinning},body:Int32Array.from(body),arms:Int32Array.from(arms)}
    }
    function move(i,x,y,z){
        const s=controls[i],b=s.joint
        s.q.copy(b.parent.matrixWorld).invert().multiply(chestWorld)
        const m=s.q.elements
        s.last.set(.001*(m[0]*x+m[4]*y+m[8]*z),.001*(m[1]*x+m[5]*y+m[9]*z),.001*(m[2]*x+m[6]*y+m[10]*z))
        b.position.add(s.last)
    }
    const ctrl=front.map(()=>[0,0,0,0,0,0])
    const speed=front.map(()=>[0,0,0,0,0,0])
    function smoothReach(key,dst,h,snap){
        const v=speed[key],pos=ctrl[key]
        const travel=ease(20,41,Math.max(Math.abs(dst[0]),Math.abs(dst[1]),Math.abs(dst[2]),Math.abs(dst[3]),Math.abs(dst[4]),Math.abs(dst[5])))
        for(let i=0;i<6;i++){
           if(snap){v[i]=0;pos[i]=dst[i];continue}
           const cap=(i%3===0?288+82*travel:i%3===1?364+105*travel:413+98*travel)*h
           const div=dst[i]-pos[i]
           const move=clamp(div,-cap,cap)
           const limited=clamp(move,v[i]-cap*.68,v[i]+cap*.68)
           v[i]=limited*move>0?Math.sign(move)*Math.min(Math.abs(limited),Math.abs(move)):0
           pos[i]+=v[i]
        }
        return pos
    }
    const backMove=new Float32Array(7)
    const lay=[0,0],freeGap=[0,0]
    // Thin garments leave room behind the two locks. Let gravity take up
    // the space progressively along each guide without crossing a raised arm.
    function settleToFabric(k,cloud,vector,h,snap){
        const {c,f,t,mesh}=cloud
        const {front,hi,handFar}=field
        const point=mesh.skinning(local)
        let clearance=100,reads=0
        const C=chestWorld.elements
        const upright=ease(-.3,-.055,C[9])*ease(.30,.06,C[9])
        for(let j=0;j<mesh.count;j++){
            const w=.18*c[j]+.66*f[j]+.94*t[j]
            if(w<.12)continue
            const x=col(point[j*3]+vector[0]*c[j]+vector[1]*f[j]+vector[2]*t[j])
            const y=row(point[j*3+1])
            if(x<2||x>=stride-2||y<1||y>=height-1)continue
            const z=point[j*3+2]+vector[3]*c[j]+vector[4]*f[j]+vector[5]*t[j]
            const p=y*stride+x
            const depth=Math.max(front[p],front[p-1],front[p+1],front[p-stride],front[p+stride],
                hi[p],hi[p+1],hi[p-1],handFar[p],handFar[p+1],handFar[p-1])
            if(depth<-200)continue
            clearance=Math.min(clearance,(z-depth-8.5)/w);reads++
        }
        freeGap[k]=reads?clearance:0
        const goal=reads?clamp(clearance*.71,0,20)*upright:0
        lay[k]=snap?goal:clamp(lay[k]+(goal-lay[k])*(1-Math.exp(-h*12)),0,Math.max(0,clearance))
        return lay[k]
    }
    // The animation has two guide segments but the outer lock needs a
    // continuous profile over the shoulders. Transfer available clearance
    // from the deep bend to the ends, expressed in the chest's rest basis.
    const bendA=new Matrix4(),bendB=new Matrix4(),bendLocal=new Matrix4(),scale3=new Vector3()
    let bendAmount=0,drop=0,tail=0
    const tiltA=new Matrix4(),tiltB=new Matrix4()
    const pivot=new Vector3(),shift=new Vector3()
    // A strand draped over a lifted cuff turns gradually from the temple.
    // Rotate its upper guide about the collar point before placing it.
    function smoothCollar(i,side,ax,az){
        const q=ease(20,68,side*ax)
        if(q<.00001)return
        const bone=bones[i],m=local,k=i*16
        const x=3.32+side*81,y=1098,z=102
        pivot.set((m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12])*.001,
                  (m[k+1]*x+m[k+5]*y+m[k+9]*z+m[k+13])*.001,
                  (m[k+2]*x+m[k+6]*y+m[k+10]*z+m[k+14])*.001)
        tiltA.makeRotationZ(side*.32*q)
        tiltB.makeRotationX(-.136*q*ease(8,46,az))
        tiltA.multiply(tiltB)
        shift.copy(pivot).applyMatrix4(tiltA).negate().add(pivot)
        tiltA.setPosition(shift).premultiply(chestWorld).multiply(toChest).multiply(bone.matrixWorld)
        tiltB.copy(bone.parent.matrixWorld).invert().multiply(tiltA)
        tiltB.decompose(bone.position,bone.quaternion,scale3)
    }
    function bendBack(h,snap,posture){
        const C=chestWorld.elements
        const lean=Math.atan2(-C[9],Math.max(.05,C[5]))
        const u=controls[upper],v=controls[lowerBack]
        const weight=ease(.25,.86,lean)
        if(weight<.0001&&bendAmount<.0001){bendAmount=drop=tail=0;return}
        const A=upper*16,B=lowerBack*16
        const ay=local[A+5]*1031-local[A+9]*119+local[A+13]
        const az=local[A+6]*1031-local[A+10]*119+local[A+14]
        const by=local[B+5]*870-local[B+9]*124+local[B+13]
        const bz=local[B+6]*870-local[B+10]*124+local[B+14]
        const dy=clamp(1130-ay,90,190)
        const clearance=ease(119,172,-az)*ease(889,999,ay)
        const free=ease(124,150,-az)*ease(904,995,ay)
        const pull=clamp(-az-99+9*clearance+5.2*free,0,108)*weight
        const span=clamp(ay-by,124,205)
        const end=clamp(pull*(1-span*.001)+11.5*free*weight,0,Math.max(0,-bz-26))
        const desA=-Math.atan2(pull,dy)
        const desB=clamp(Math.asin(clamp((pull-end)/span,-.51,.51)),-.36,.36)
        const r=snap?1:1-Math.exp(-h*19.5)
        bendAmount+=r*(weight-bendAmount)
        drop+=r*(desA-drop)
        tail+=r*(desB-tail)
        if(Math.abs(drop)+Math.abs(tail)<.00001)return
        const dz=-Math.tan(drop)*dy
        const rise=-Math.min(26,dz*.25)
        const y0=ay*.001,z0=az*.001
        const toPose=(joint,angle,m)=>{
            const yy=Math.cos(angle),zz=Math.sin(angle)
            m.makeRotationX(angle)
            m.setPosition(0,y0-yy*y0+zz*z0+rise*.001,z0-zz*y0-yy*z0+dz*.001)
            m.premultiply(chestWorld).multiply(toChest).multiply(joint.matrixWorld)
        }
        toPose(u.joint,drop,bendA);toPose(v.joint,tail,bendB)
        const solve=(joint,m)=>{
            bendLocal.copy(joint.parent.matrixWorld).invert().multiply(m)
            bendLocal.decompose(joint.position,joint.quaternion,scale3)
        }
        solve(u.joint,bendA)
        u.joint.updateMatrixWorld(true)
        solve(v.joint,bendB)
        v.joint.updateMatrixWorld(true)
        for(const j of rear.joints){
            scratch.multiplyMatrices(toChest,bones[j].matrixWorld).multiply(boneInverses[j]).multiply(main.bindMatrix)
            const off=j*16
            scratch.toArray(local,off)
            local[off+12]*=1000;local[off+13]*=1000;local[off+14]*=1000
        }
    }
    function updateFlex(step,snap,freeze=false){
        if(!flex.length)return
        root.updateMatrixWorld(true)
        for(const f of flex){
            for(const j of f.all){
                scratch.multiplyMatrices(toChest,bones[j].matrixWorld).multiply(boneInverses[j]).multiply(main.bindMatrix)
                const off=j*16
                scratch.toArray(local,off)
                local[off+12]*=1000;local[off+13]*=1000;local[off+14]*=1000
            }
            if(freeze)f.freeze(local)
            else f.apply(local,step,snap)
        }
    }
    function apply(top,dt,posture,clip,cut=false){
        if(frame)reset()
        const cover=forLayer(top)
        root.updateMatrixWorld(true)
        chestWorld.multiplyMatrices(bones[chest].matrixWorld,boneInverses[chest])
        toChest.copy(chestWorld).invert()
        for(const j of used){
            scratch.multiplyMatrices(toChest,bones[j].matrixWorld).multiply(boneInverses[j]).multiply(main.bindMatrix)
            const off=j*16
            scratch.toArray(local,off)
            local[off+12]*=1000;local[off+13]*=1000;local[off+14]*=1000
        }
        const snap=cut||!valid||dt>.2||dt<0
        const step=clamp(dt,0,.1)
        for(const s of memory){s.v.copy(s.joint.position);s.orient.copy(s.joint.quaternion)}
        if(!snap&&dt===0){
            for(const s of memory){s.joint.position.add(s.last);s.joint.quaternion.copy(s.keep)}
            updateFlex(0,false,true)
            frame=true;return
        }
        bendBack(step,snap,posture)
        field.paint(cover,local,hands,head)
        field.nape=top.name==='Mio10_Top'&&clip==='lesson__prop'
        field.edge=top.name==='Mio10_Top'&&clip==='read__margin'
        field.lean=ease(.12,.41,-drop)
        // Use the elbow and wrist positions in the chest frame to start
        // rotating a lock around the lifted sleeve before its leading edge
        // closes off the narrow path between cuff and shoulder.
        field.turn=field.fold=field.bridge=0
        for(let k=0;k<2;k++){
            const s=k?-1:1
            const point=(i,q,x,y,z)=>local[i*16+q]*x+local[i*16+q+4]*y+local[i*16+q+8]*z+local[i*16+q+12]
            const e=d=>point(elbows[k],d,3.35+219*s,919,.702)
            const w=d=>point(wristsGuide[k],d,3.35+339*s,740,-5.298)
            const x=s*(e(0)-3.35),y=e(1),z=e(2)
            // Slip the right lock behind the hand as the book opens. Once
            // the elbow drops, soften the bow constraint so the lock can
            // relax on top of the ribbon without changing contact sides.
            if(clip==='flip'&&k===1){
                field.turn=ease(-167,-61,w(0))*ease(1019,974,w(1))
                field.fold=field.turn*ease(-59,-12,w(0))
                if(top===main)field.bridge=ease(925,911,e(1))*ease(.04,.37,field.turn)
            }
            field.overhead[k]=Math.max(ease(1139,1281,w(1)),ease(1068,1200,y))
            field.cuff[k]=ease(194,159,x)*ease(55,113,x)*ease(823,885,y)*ease(982,932,y)*ease(-45,-4,z)*ease(91,42,z)
                *ease(190,207,w(2))*ease(247,222,w(2))*ease(124,99,s*(w(0)-3.35))*ease(814,915,w(1))*ease(1070,990,w(1))
            field.clasp[k]=ease(224,155,x)*ease(17,118,z)*ease(795,911,y)*ease(1147,1047,y)*ease(183,249,w(2))*ease(821,1068,w(1))
            field.reach[k]=ease(188,141,x)*ease(36,116,x)*ease(109,168,z)*ease(800,949,y)*ease(1172,1050,y)*ease(181,237,w(2))*ease(922,1090,w(1))
            // Here both wrists stay in front of the hair. Keep the two
            // locks inside this moving gap instead of lifting them over
            // the cuffs whenever the grip bobs up. Distances are in mm.
            if(clip==='wash__hands'){
                field.cuff[k]=0
                field.clasp[k]=k ? .56*ease(248,204,w(2)) : .65*ease(342,282,w(2))
            }
        }
        if(field.turn)field.clasp[1]=Math.max(field.clasp[1],.88*field.turn)
        // In the two-hand carry motion the hands form a moving gate.
        // Start moving the outside of both locks onto the sleeves before
        // the wrists close, then release as their separation grows again.
        field.carry=clip==='walk__gather'&&top===main
        if(field.carry){
            const wristX=(k)=>{
                const j=wristsGuide[k]*16,s=k?-1:1
                return local[j]*(3.35+339*s)+local[j+4]*740-local[j+8]*5.298+local[j+12]
            }
            const gap=wristX(0)-wristX(1),closing=ease(352,216,gap)
            field.cuff[1]=Math.max(field.cuff[1],.94*ease(394,245,gap))
            field.clasp[0]=Math.max(field.clasp[0],.84*closing)
        }
        const settle=ease(.19,.657,chestWorld.elements[9])
        for(let k=0;k<2;k++){
            const section=front[k],side=section.side,lag=flow[k]
            const id=head*16
            const u=local[id]*side*84+local[id+4]*1248+local[id+8]*69+local[id+12]
            const target=snap?0:clamp((lag.last-u)*.049/Math.max(.008,step),-7,7)
            if(snap)lag.x=lag.v=0
            else {
               const n=Math.max(1,Math.ceil(step*120)),h=step/n
               for(let i=0;i<n;i++){lag.v+=h*((target-lag.x)*240-20*lag.v);lag.x+=h*lag.v}
            }
            lag.last=u
            const wind=(posture==='lie'||posture==='transition')?0:lag.x
            const r=smoothReach(k,movers[k](local,step,snap,wind,settle),step,snap)
            const settleDistance=settleToFabric(k,section,r,step,snap)
            const [collar,lower,tip]=section.keys
            smoothCollar(collar,side,r[0],r[3])
            move(collar,r[0],0,r[3]-.18*settleDistance)
            // Counter the length added by bending over a raised cuff.
            // Use squared transverse displacement of the last two guides
            // and fair the middle guide without translating either end.
            const lifted=field.carry&&side<0
            const takeup=lifted ? Math.min(27,(r[2]*r[2]+r[5]*r[5]+.48*(r[1]*r[1]+r[4]*r[4]))/350) : 0
            const arc=lifted ? .35*ease(.23,.71,field.cuff[1]) : 0
            const midX=r[1]+arc*(r[0]-2*r[1]+r[2]),midZ=r[4]+arc*(r[3]-2*r[4]+r[5])
            move(lower,midX,14*settle+.38*takeup,midZ-.66*settleDistance)
            move(tip,r[2]-midX,36*settle+.62*takeup,r[5]-midZ-.28*settleDistance)
        }
        const z=rearMover(local,step,snap)
        for(let j=0;j<7;j++){
            backMove[j]=snap?z[j]:clamp(z[j],backMove[j]-step*230,backMove[j]+step*400)
            move(rear.joints[j],0,0,-backMove[j])
        }
        updateFlex(step,snap)
        for(const s of memory){s.last.copy(s.joint.position).sub(s.v);s.keep.copy(s.joint.quaternion)}
        frame=true;valid=true;
    }
    return {restore:reset,clear,prepare:forLayer,apply}
}
