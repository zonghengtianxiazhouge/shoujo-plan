// Shader Model 6.5. All hit tests use DXR inline queries on the complete
// glTF geometry of the area. Coordinates, colours and distances are linear.
RaytracingAccelerationStructure scene : register(t0);
StructuredBuffer<uint4> triangles : register(t1);
ByteAddressBuffer records : register(t2);
ByteAddressBuffer palette : register(t3);
Texture2D<float4> images[] : register(t4);
SamplerState tileFilter : register(s0);
RWByteAddressBuffer frame : register(u0);
RWByteAddressBuffer previous : register(u1);
RWByteAddressBuffer history : register(u2);

cbuffer Camera : register(b0) {
    float4 film, eye, across, up, forward, solar, direct, sky, earth, horizon, zenith;
    float2 windKm;
    float surround,sharedSurface;
    float firstRow;
}
#define ROOT "RootConstants(num32BitConstants=49,b0),SRV(t0),SRV(t1),SRV(t2),SRV(t3),UAV(u0),UAV(u1),UAV(u2)," \
             "DescriptorTable(SRV(t4,numDescriptors=unbounded,flags=DATA_STATIC))," \
             "StaticSampler(s0,filter=FILTER_MIN_MAG_MIP_LINEAR,addressU=TEXTURE_ADDRESS_WRAP," \
             "addressV=TEXTURE_ADDRESS_WRAP,addressW=TEXTURE_ADDRESS_WRAP)"

#include "RayAtmosphere.hlsli"

struct Surface {
    float3 n, geo, pigment;
    float rough, metal;
    uint flags,identity;
};
struct Sample {
    float4 dye;
    uint3 corners;
    float3 bary;
    float2 coords[3];
    uint finish;
};

uint4 vertex(uint id) { return records.Load4(id*16); }
float4 rgba(uint bits) { return float4(uint4(bits,bits>>8,bits>>16,bits>>24)&255)/255.; }
float2 pair(uint v) { return float2(f16tof32(v),f16tof32(v>>16)); }
uint halfPair(float x,float y) { return f32tof16(x)|(f32tof16(y)<<16); }
float3 octahedron(float2 xy) {
    float3 n=float3(xy,1.-abs(xy.x)-abs(xy.y));
    n.xy+=float2(n.x<0?1:-1,n.y<0?1:-1)*max(0.,-n.z);
    return n;
}
float3 unpackNormal(uint v) {
    return octahedron(float2(int(v<<16)>>16,int(v)>>16)/32767.);
}
float2 projectNormal(float3 n) {
    n/=max(.00001,dot(abs(n),1.));
    float2 xy=n.z>=0?n.xy:(1.-abs(n.yx))*float2(n.x<0?-1:1,n.y<0?-1:1);
    return .5+.5*xy;
}
// Texture2D decodes BGRA sRGB before filtering. The two packed data
// channels of normal and surface response maps stay linear.
float maskAlpha(uint3 table,float2 uv) {
    float2 p=frac(uv)*table.yz-.5,f=frac(p);
    int2 lo=int2(floor(p)),size=int2(table.yz);
    lo+=int2(lo.x<0?size.x:0,lo.y<0?size.y:0);
    int2 hi=lo+1;
    hi=int2(hi.x==size.x?0:hi.x,hi.y==size.y?0:hi.y);
    uint idx=NonUniformResourceIndex(table.x);
    return lerp(lerp(images[idx].Load(int3(lo,0)).a,images[idx].Load(int3(hi.x,lo.y,0)).a,f.x),
                lerp(images[idx].Load(int3(lo.x,hi.y,0)).a,images[idx].Load(int3(hi,0)).a,f.x),f.y);
}
// Keep the original 16:1 footprint. SampleLevel handles the short axis
// and both mips in hardware. At an odd-size transition the two levels
// belong to different chains, so interpolate their bilinear samples here.
float4 mapped(uint4 table,float2 uv,float4 footprint) {
    float major=length(footprint.xy*table.yz),minor=length(footprint.zw*table.yz);
    float width=max(1.,max(minor,major*.0625));
    uint taps=min(16u,max(1u,(uint)ceil(major/width)));
    float lod=min(log2(width),float(table.w&15u));
    uint cuts=table.w>>4,bit=1u<<(uint)lod;
    uint prior=cuts&(bit-1u);
    uint index=table.x+countbits(prior);
    float local=lod-float(int(firstbithigh(prior))+1);
    bool separate=(cuts&bit)!=0&&frac(lod)>.0001;
    float4 sum=0;
    [loop] for(uint i=0;i<taps;i++) {
        float2 q=frac(uv+footprint.xy*((i+.5)/taps-.5));
        float4 s=images[NonUniformResourceIndex(index)].SampleLevel(tileFilter,q,local);
        if(separate) {
            float4 t=images[NonUniformResourceIndex(index+1)].SampleLevel(tileFilter,q,0.);
            s=lerp(s,t,frac(lod));
        }
        sum+=s;
    }
    return sum/taps;
}

Sample surfaceAt(uint first,uint primitive,float2 uv) {
    Sample s;
    uint offset=3*(first+primitive);
    s.corners=uint3(triangles[offset].w,triangles[offset+1].w,triangles[offset+2].w);
    uint4 a=vertex(s.corners.x),b=vertex(s.corners.y),c=vertex(s.corners.z);
    s.finish=a.w;
    s.bary=float3(1.-uv.x-uv.y,uv);
    s.dye=s.bary.x*rgba(a.x)+s.bary.y*rgba(b.x)+s.bary.z*rgba(c.x);
    s.dye.rgb*=s.dye.rgb;
    s.coords[0]=pair(a.y);s.coords[1]=pair(b.y);s.coords[2]=pair(c.y);
    return s;
}
bool covers(uint instance,uint primitive,float2 uv,bool shadow) {
    uint attr=vertex(triangles[(instance+primitive)*3].w).w>>24;
    if(shadow&&(attr&4))return false;
    if((attr&34)==0)return true;
    Sample s=surfaceAt(instance,primitive,uv);
    float opacity=s.dye.a;
    uint tile=s.finish&255;
    if(tile!=0) {
        float2 st=s.coords[0]*s.bary.x+s.coords[1]*s.bary.y+s.coords[2]*s.bary.z;
        uint3 map=palette.Load3(64*tile);
        float a=images[NonUniformResourceIndex(map.x)].SampleLevel(tileFilter,frac(st),0.).a;
        // At a cut edge, sampler-coordinate quantisation must not change
        // a binary shadow or let a primary ray jump to the next surface.
        if(abs(opacity*a-((attr&2)!=0?.32:.5))<.01)a=maskAlpha(map,st);
        opacity*=a;
    }
    return opacity>=((attr&2)!=0?.32:.5);
}
// Transmitting through a pane advances the query origin along the same
// ray. Keep the full distance since the eye or the last change of direction.
static const float paneStep=.0014;
bool hit(float3 p,float3 d,float cone,float through,inout float distance,out Surface material) {
    material=(Surface)0;
    RayDesc ray={p,.00072,d,distance};
    RayQuery<RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> q;
    q.TraceRayInline(scene,0,1,ray);
    while(q.Proceed()) {
        if(covers(q.CandidateInstanceID(),q.CandidatePrimitiveIndex(),q.CandidateTriangleBarycentrics(),false))
            q.CommitNonOpaqueTriangleHit();
    }
    if(q.CommittedStatus()!=COMMITTED_TRIANGLE_HIT)return false;
    uint first=q.CommittedInstanceID(),primitive=q.CommittedPrimitiveIndex();
    Sample s=surfaceAt(first,primitive,q.CommittedTriangleBarycentrics());
    uint k=3*(first+primitive);
    float3 a=asfloat(triangles[k].xyz),b=asfloat(triangles[k+1].xyz),c=asfloat(triangles[k+2].xyz);
    distance=q.CommittedRayT();
    float3 e0=mul((float3x3)q.CommittedObjectToWorld3x4(),b-a);
    float3 e1=mul((float3x3)q.CommittedObjectToWorld3x4(),c-a);
    float3 g=cross(e0,e1);
    float area=max(length(g),1.e-16);
    material.geo=(dot(g,d)>0?-g:g)/area;
    float3 normal=material.geo;
    if((s.finish&0x01000000)!=0) {
        float3 n=s.bary.x*unpackNormal(vertex(s.corners.x).z)+
                 s.bary.y*unpackNormal(vertex(s.corners.y).z)+
                 s.bary.z*unpackNormal(vertex(s.corners.z).z);
        if(dot(n,n)>.01)normal=normalize(mul(n,(float3x3)q.CommittedWorldToObject3x4()));
    }
    normal=dot(normal,d)>0?-normal:normal;
    material.pigment=s.dye.rgb;
    material.rough=((s.finish>>8)&255)/255.;
    material.metal=((s.finish>>16)&255)/255.;
    material.flags=s.finish>>24;
    material.identity=records.Load(q.CommittedInstanceIndex()*4)*0x9e3779b9u+s.finish;
    uint addr=(s.finish&255)*64;
    if(addr!=0) {
        float2 ax=s.coords[1]-s.coords[0],ay=s.coords[2]-s.coords[0];
        float2 st=s.coords[0]+s.bary.y*ax+s.bary.z*ay;
        float3 tu=e0*ay.y-e1*ax.y,tv=e1*ax.x-e0*ay.x;
        float3 gradU=cross(tv,material.geo)/area,gradV=cross(material.geo,tu)/area;
        float3 acrossRay=cross(d,material.geo);
        float3 side=dot(acrossRay,acrossRay)>.00001?normalize(acrossRay):normalize(e0);
        float3 along=cross(material.geo,side);
        float width=(through+distance)*cone;
        float4 footprint=width*float4(float2(dot(gradU,along),dot(gradV,along))/max(.035,abs(dot(material.geo,d))),
                                      float2(dot(gradU,side),dot(gradV,side)));
        if(dot(footprint.xy,footprint.xy)<dot(footprint.zw,footprint.zw))footprint=footprint.zwxy;
        material.pigment*=mapped(palette.Load4(addr),st,footprint).rgb;
        uint4 normalMap=palette.Load4(addr+16),response=palette.Load4(addr+32);
        float3 info=asfloat(palette.Load3(addr+48));
        if(response.x!=0) {
            float2 orm=mapped(response,st,footprint).xy;
            material.rough=min(material.rough,orm.x*info.y);
            material.metal*=orm.y;
        }
        float wet=info.z*direct.w;
        material.rough=lerp(material.rough,.102,wet*.96);
        float det=ax.x*ay.y-ax.y*ay.x;
        float3 tangent=tu-normal*dot(normal,tu);
        if(normalMap.x!=0&&abs(det)>1.e-14&&dot(tangent,tangent)>1.e-22) {
            float direction=sign(det);
            tangent=normalize(tangent)*direction;
            float3 acrossT=cross(normal,tangent);
            float3 bitangent=dot(acrossT,tv)*direction<0?-acrossT:acrossT;
            float2 xy=mapped(normalMap,st,footprint).xy*2.-1.;
            float3 mappedN=normalize(normal*sqrt(max(1.e-6,1.-dot(xy,xy)))+
                            (tangent*xy.x+bitangent*xy.y)*info.x*(1.-.82*wet));
            if(dot(mappedN,d)<0.)normal=mappedN;
        }
    }
    material.n=normal;
    return true;
}
bool obscured(float3 site,float3 dir,float limit) {
    RayDesc ray={site,.00081,dir,limit};
    RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH|RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> q;
    q.TraceRayInline(scene,0,2,ray);
    while(q.Proceed()) {
        if(covers(q.CandidateInstanceID(),q.CandidatePrimitiveIndex(),q.CandidateTriangleBarycentrics(),true))
            q.CommitNonOpaqueTriangleHit();
    }
    return q.CommittedStatus()==COMMITTED_TRIANGLE_HIT;
}
float3 skyAbove(float3 d) {
    float3 daylight=lerp(horizon.rgb,zenith.rgb,smoothstep(.01,.77,d.y));
    return lerp(earth.rgb*.42,daylight,smoothstep(-.32,.04,d.y));
}
float3 scatter(float3 n,float2 uv) {
    float3 x=normalize(cross(n,abs(n.y)<.8?float3(0,1,0):float3(1,0,0)));
    float3 y=cross(n,x);
    float st,ct;
    sincos(6.2831853*uv.y,st,ct);
    return n*sqrt(1.-uv.x)+(x*ct+y*st)*sqrt(uv.x);
}
uint mixbits(uint v) {
    v^=v>>16;v*=0x7feb352d;v^=v>>15;v*=0x846ca68b;return v^(v>>16);
}
float2 sequence(uint seed,uint stream) {
    uint a=mixbits(seed+stream*0xcc9e2d51),b=mixbits(a);
    return frac((float2(uint2(a,b)&16777215)+.5)/16777216.+film.z*float2(.7548776662,.5698402910));
}
// Match the switch in house-light.ts. The w lanes carry the transform
// and dimensions of the sleeping room and its actual lower lamp setting.
float homePower(float3 p) {
    if(sky.w<=0.||p.y<0.||p.y>=3.)return 1.;
    float2 q=p.xz-float2(eye.w,across.w);
    float2 local=float2(dot(q,float2(up.w,forward.w)),dot(q,float2(-forward.w,up.w)));
    if(any(abs(local)>=float2(sky.w,earth.w)))return 1.;
    return p.y<horizon.w?zenith.w:0.;
}
// This is light on the surface hit by a secondary ray. Primary lamp
// illumination stays in the material shader, so it is never counted twice.
float3 fixtures(float3 p,Surface m,float2 sampleUV) {
    uint start=palette.Load(0);
    int4 bounds=asint(palette.Load4(start));
    int2 cell=int2(floor(p.xz*.25))-bounds.xy;
    if(any(cell<0)||any(cell>=bounds.zw))return 0.;
    uint2 range=palette.Load2(start+16+8*(cell.y*bounds.z+cell.x));
    float3 sum=0.;
    [loop] for(uint i=0;i<range.y;i++){
        uint at=start+range.x+i*32;
        float4 lamp=asfloat(palette.Load4(at));
        float3 dir=lamp.xyz-p;
        float s=dot(dir,dir)/(lamp.w*lamp.w);
        if(s>=1.)continue;
        float3 info=asfloat(palette.Load3(at+16));
        float power=info.x;
        if(info.y>2.5)power*=smoothstep(.09,.77,solar.w)+direct.w*.13;
        else if(info.y>.5)power*=1.+solar.w*.484;
        else power*=(1.+solar.w*.83)*homePower(lamp.xyz);
        if(power<.001)continue;
        // Sample positions on the emitting area, not the socket centre.
        float r=clamp(info.z,.036,.32);
        dir.xz+=r*(sampleUV*2.-1.);
        float d=length(dir);
        dir/=max(.001,d);
        float facing=saturate(dot(dir,m.n));
        if(facing<=0.)continue;
        float limit=d-max(.136,1.12*r);
        if(limit>.002&&obscured(p+m.geo*.0017,dir,limit))continue;
        float3 light=(info.y<.5||info.y>2.5)?float3(1.23,.847,.529):float3(.842,.98,1.179);
        sum+=light*(power*facing*(1.-s)*(1.-s)/(1.+3.796*s));
    }
    return sum;
}
float3 receive(float3 p,float3 view,Surface m,float3 sun) {
    float nl=dot(m.n,sun);
    float3 result=0;
    if((nl>0||(m.flags&16)!=0)&&!obscured(p+m.geo*(dot(m.geo,sun)>0?.0019:-.0019),sun,740.)) {
        float3 matte=m.pigment*(1.-m.metal);
        if(nl<0)result=matte*float3(.43,.53,.24)*abs(nl);
        else{
            float3 h=normalize(sun+view);
            float a2=pow(max(.16,m.rough),4);
            float nh=saturate(dot(m.n,h)),den=1.-nh*nh*(1.-a2);
            float3 f=lerp(.04,m.pigment,m.metal);
            result=(matte+f*min(12.,.25*a2/(den*den+1.e-6)))*nl;
        }
        result*=direct.rgb;
    }
    if((m.flags&64)!=0)result+=float3(3.75,3.88,4.)*(1.-.24*solar.w);
    else if((m.flags&128)!=0)result+=float3(3.91,2.87,1.72)*homePower(p)*(.74+.26*solar.w);
    else if((m.flags&8)!=0)result+=float3(3.96,2.88,1.63)*(.04+.86*smoothstep(.06,.75,solar.w));
    return result;
}
// Integrate a visible patch of atmosphere outside the ray-query loop.
// Carry the final ray direction through any intervening glass or metal.
struct Escape { float3 p,dir,gain;float cone; };
float3 transport(float3 p,float3 dir,uint seed,bool glossy,float cone,out Escape skyRay) {
    skyRay=(Escape)0;
    float3 gain=1,energy=0;
    float through=0.;
    int depth=0;
    [loop] for(int step=0;step<10;step++) {
        Surface h;
        float length=740.;
        if(!hit(p,dir,cone,through,length,h)){
            if(glossy&&depth==0) {
                skyRay.p=p; skyRay.dir=dir; skyRay.gain=gain; skyRay.cone=cone;
            }else energy+=gain*lerp(earth.rgb,sky.rgb,.5+.5*dir.y);
            break;
        }
        p+=dir*length;
        if((h.flags&4)!=0) {
            through+=length+paneStep;
            if((h.flags&16)!=0){
                energy+=gain*h.pigment*.46*lerp(earth.rgb,sky.rgb,.5+.5*h.n.y);
                gain*=.47;
                p+=dir*paneStep;
                continue;
            }
            float rim=pow(1.-saturate(-dot(h.n,dir)),5);
            float f=.046+.916*rim;
            if(glossy)energy+=gain*f*skyAbove(reflect(dir,h.n));
            gain*=float3(.865,.937,.976)*(1.-f);
            p+=dir*paneStep;
            continue;
        }
        through=0.;
        float2 u=sequence(seed,2+step*2);
        float3 sun=scatter(solar.xyz,float2(.0000217*u.x,u.y));
        energy+=gain*receive(p,-dir,h,sun);
        if(depth==0&&(h.flags&8)==0)
            energy+=gain*h.pigment*(1.-h.metal)*fixtures(p,h,u);
        float2 rnd=sequence(seed,3+step*2);
        p+=h.geo*.0022;
        if(h.metal>.55) {
            gain*=h.pigment;
            cone=max(cone,.26*h.rough*h.rough);
            dir=normalize(lerp(reflect(dir,h.n),scatter(h.n,rnd),h.rough*h.rough));
        }else{
            gain*=h.pigment*(1.-h.metal);
            dir=scatter(h.n,rnd);
            cone=max(.035,cone);
            depth++;
        }
        if(dot(dir,h.geo)<0)dir=reflect(dir,h.geo);
        if(depth>=3||max(gain.x,max(gain.y,gain.z))<.0017)break;
    }
    return energy;
}
uint colour(float3 c,float a) {
    // Square-root encoding retains dark-wood precision and HDR highlights.
    uint4 v=uint4(round(saturate(float4(sqrt(max(0.,c)*.25),a))*255.));
    return v.x|(v.y<<8)|(v.z<<16)|(v.w<<24);
}

#include "RayTemporal.hlsli"

// Six radial-depth views anchored to the player rather than the moving
// display camera. The four side faces use individually tested camera arms.
float3 surroundingRay(uint2 coord,uint side,inout float3 origin) {
    uint face=coord.x/side+3*(coord.y/side);
    float2 p=((coord%side)+.5)*(2./side)-1.;
    float3 right=float3(across.x,0.,across.z);
    float3 back=float3(-across.z,0.,across.x);
    float3 top=float3(0.,1.,0.);
    if(face==0){origin-=right*across.y;return right+top*p.y-back*p.x;}
    if(face==1){origin+=right*up.x;return -right+top*p.y+back*p.x;}
    if(face==2)return top+right*p.x-back*p.y;
    if(face==3)return -top+right*p.x+back*p.y;
    if(face==4){origin-=back*up.z;return back+right*p.x+top*p.y;}
    origin+=back*forward.y;
    return -back-right*p.x+top*p.y;
}

[RootSignature(ROOT)]
[numthreads(8,8,1)]
void main(uint3 id:SV_DispatchThreadID) {
    uint2 size=uint2(film.xy);
    id.y+=uint(firstRow);
    if(any(id.xy>=size))return;
    uint k=id.y*size.x+id.x,total=size.x*size.y;
    float2 uv=(id.xy+.5)/film.xy;
    float2 filmPoint=uv*2.-1.;
    float3 origin=eye.xyz;
    float3 axis=forward.xyz+filmPoint.x*across.xyz+filmPoint.y*up.xyz;
    if(surround>0.)axis=surroundingRay(id.xy,size.x/3,origin);
    float3 ray=normalize(axis);
    float3 depthAxis=surround>0.?ray:forward.xyz;
    float3 p=origin,normal=0,glossNormal=0,irradiance=0,glint=0;
    float diffuseZ=0,glossyZ=0,sunlight=1;
    uint2 tags=0;
    float3 matteGeo=0,mirrorGeo=0;
    float roughness=0;
    Escape skyRay=(Escape)0;
    uint seed=mixbits(k);
    float pixel=surround>0.?6./(film.x*length(axis)):2.*length(up.xyz)/film.y;
    [loop] for(int layer=0;layer<5;layer++) {
        Surface m;
        float through=dot(p-origin,ray);
        float length=740.-through;
        if(length<=.00072||!hit(p,ray,pixel,through,length,m))break;
        p+=ray*length;
        float depth=dot(p-origin,depthAxis);
        bool pane=(m.flags&4)!=0;
        if(glossyZ==0&&(m.flags&20)!=20&&(pane||m.rough<.68||m.metal>.12)) {
            glossyZ=depth;
            tags.y=identifier(m);mirrorGeo=m.geo;roughness=pane?.04:m.rough;
            float3 reflected=reflect(ray,m.n);
            float spread=pane?.0018:m.rough*m.rough;
            float2 u=sequence(seed,23);
            float3 wave=scatter(reflected,float2(u.x*min(1.,spread*spread),u.y));
            if(dot(wave,m.n)<=0)wave=reflected;
            if(dot(wave,m.geo)<0)wave=reflect(wave,m.geo);
            glint=transport(p+.0023*m.geo,wave,seed^0x73bc8199,true,max(pixel,spread*.26),skyRay);
            normal=glossNormal=m.n;
        }
        if(pane){p+=ray*paneStep;continue;}
        normal=m.n;
        diffuseZ=depth;
        tags.x=identifier(m);matteGeo=m.geo;
        // The primary ray also sees roofs and trees outside the near
        // raster shadow map. Integrate the sun's solid angle at the hit.
        float2 disc=sequence(seed,29);
        sunlight=0.;
        float2 sampleUV=sequence(seed,0);
        // Antithetic pairs cover both halves of the sky and solar disc
        // in each exposure, even on pixels just revealed by a corner.
        [loop] for(uint i=0;i<2;i++) {
            float2 d=i==0?disc:float2(1.-disc.x,disc.y+.5);
            float3 towardSun=scatter(solar.xyz,float2(.0000217*d.x,d.y));
            float3 offset=m.geo*(dot(m.geo,towardSun)>0?.00175:-.00175);
            if(!obscured(p+offset,towardSun,740.))sunlight+=.5;
            float2 uvPair=i==0?sampleUV:float2(1.-sampleUV.x,sampleUV.y+.5);
            float3 incoming=scatter(normal,uvPair);
            if(dot(incoming,m.geo)<0)incoming=reflect(incoming,m.geo);
            Escape unused;
            irradiance+=.5*transport(p+.0022*m.geo,incoming,seed^i,false,max(.035,pixel),unused);
        }
        break;
    }
    if(any(skyRay.gain>0.)) {
        glint+=skyRay.gain*cloudscape(skyRay.dir,skyAbove(skyRay.dir),solar.xyz,skyRay.p,
                                     windKm,zenith.rgb,horizon.rgb,direct.w,solar.w,min(.045,skyRay.cone));
    }
    integrate(k,ray,float2(diffuseZ,glossyZ),tags,matteGeo,mirrorGeo,roughness,irradiance,glint,sunlight);
    float2 mask=projectNormal(normal);
    // A window needs both independent depths. On opaque pixels the second
    // half is free to hold visibility and a bit for specular coverage.
    float aux=diffuseZ>0&&glossyZ==diffuseZ?-1.-sunlight:
              diffuseZ>0&&glossyZ==0?-3.-sunlight:glossyZ;
    if(sharedSurface>0.) {
        // Keep linear half precision throughout the native denoiser.
        uint2 oct=uint2(round(saturate(mask)*255.));
        // A pane never stores direct sun for the surface behind it. Keep
        // its own reflection normal in that space for all four filter passes.
        uint meta=f32tof16(sunlight);
        if(aux>=0.&&glossyZ>0.){
            uint2 g=uint2(round(saturate(projectNormal(glossNormal))*255.));
            meta=g.x|(g.y<<8);
        }
        frame.Store4(k*16,uint4(halfPair(irradiance.r,irradiance.g),halfPair(irradiance.b,glint.r),
                                 halfPair(glint.g,glint.b),oct.x|(oct.y<<8)|(meta<<16)));
        frame.Store(total*16+k*4,halfPair(diffuseZ,aux));
    }else{
        // Byte inspection for the offline native verifier, never the player.
        frame.Store(k*4,colour(irradiance,mask.x));
        frame.Store((total+k)*4,colour(glint,mask.y));
        frame.Store((2*total+k)*4,halfPair(diffuseZ,aux));
    }
}
