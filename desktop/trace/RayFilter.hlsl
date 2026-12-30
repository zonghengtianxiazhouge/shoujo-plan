// Four edge-aware à trous passes on the producer GPU. The camera and the
// six world faces share the same spatial kernel and the same linear input.
// No gamma transform or 8-bit conversion between the bounces and the filter.
RWByteAddressBuffer source : register(u0);
RWByteAddressBuffer target : register(u1);
cbuffer Parameters : register(b0) {
    float width,height,spacing,exposures,cube;
}
#define ROOT "RootConstants(num32BitConstants=5,b0),UAV(u0),UAV(u1)"

struct Point {
    float3 light,gloss,normal;
    float2 depth;
    float sun;
    uint signs,distances,glossSign;
};

float3 unfold(uint xy) {
    float2 p=float2(xy&255,(xy>>8)&255)/127.5-1.;
    float3 n=float3(p,1.-abs(p.x)-abs(p.y));
    n.xy+=float2(p.x<0?1.:-1.,p.y<0?1.:-1.)*max(0.,-n.z);
    return normalize(n);
}
Point sampleAt(uint k,uint total) {
    uint4 f=source.Load4(k*16);
    Point p;
    p.signs=f.w&65535;
    p.normal=unfold(p.signs);
    p.distances=source.Load(total*16+k*4);
    float z=f16tof32(p.distances);
    float aux=f16tof32(p.distances>>16);
    p.depth=float2(z,aux>=0.?aux:aux< -2.5?0.:z);
    p.sun=aux<0.?f16tof32(f.w>>16):-1.;
    p.glossSign=aux>0.?f.w>>16:p.signs;
    p.light=float3(f16tof32(f.x),f16tof32(f.x>>16),f16tof32(f.y));
    p.gloss=float3(f16tof32(f.y>>16),f16tof32(f.z),f16tof32(f.z>>16));
    return p;
}
uint halves(float a,float b) {return f32tof16(a)|(f32tof16(b)<<16);}
// Encode once, after filtering. Eleven/eleven/ten bits are available now
// that normals are consumed on the same device and no longer need an alpha.
uint radiance(float3 rgb) {
    uint3 p=uint3(round(sqrt(saturate(rgb*.25))*float3(2047.,2047.,1023.)));
    return p.x|(p.y<<11)|(p.z<<22);
}
static const float radial[3]={1.,.5827482524,.1153251210}; // exp(-.54 * n^2)

[RootSignature(ROOT)]
[numthreads(8,8,1)]
void main(uint3 id:SV_DispatchThreadID) {
    int2 size=int2(width,height);
    int2 pixel=int2(id.xy);
    if(any(pixel>=size))return;
    uint total=size.x*size.y,k=pixel.x+pixel.y*size.x;
    Point p=sampleAt(k,total);
    int stepSize=int(spacing);
    if(max(p.depth.x,p.depth.y)>.01) {
        int2 lower=0,upper=size-1;
        if(cube>0.){
            int side=size.x/3;
            lower=(pixel/side)*side;
            upper=lower+side-1;
        }
        float2 invSigma=1./(.0031+p.depth*.0023*spacing);
        float3 light=0.,gloss=0.;
        float2 sum=0.,penumbra=0.;
        float3 glossNormal=unfold(p.glossSign);
        [loop] for(int j=-2;j<=2;j++){
            [loop] for(int i=-2;i<=2;i++){
                int2 q=clamp(pixel+int2(i,j)*stepSize,lower,upper);
                Point a=sampleAt(q.x+q.y*size.x,total);
                float2 edge=abs(a.depth-p.depth)*invSigma;
                float d=saturate(dot(p.normal,a.normal));
                float d3=d*d*d,d6=d3*d3;
                float g=(p.glossSign==p.signs&&a.glossSign==a.signs)?d:
                         saturate(dot(glossNormal,unfold(a.glossSign)));
                float g3=g*g*g,g6=g3*g3,g12=g6*g6;
                float2 support=float2(d6*d3,g12*g12);
                float2 w=(radial[abs(i)]*radial[abs(j)])*exp(-edge)*support*step(.01,a.depth);
                light+=a.light*w.x;
                gloss+=a.gloss*w.y;
                if(stepSize<=2&&a.sun>=0.)penumbra+=float2(a.sun,1.)*w.x;
                sum+=w;
            }
        }
        float noise=1.-smoothstep(4.,134.,exposures);
        if(p.sun>=0.&&penumbra.y>.01)
            p.sun=lerp(p.sun,penumbra.x/penumbra.y,(.78*noise+.06)/spacing);
        if(sum.x>.01)p.light=lerp(p.light,light/sum.x,.43+.54*noise);
        if(sum.y>.01)p.gloss=lerp(p.gloss,gloss/sum.y,(.28+.65*noise)/(1.+.146*spacing*spacing));
    }
    if(stepSize<8) {
        target.Store4(k*16,uint4(halves(p.light.r,p.light.g),halves(p.light.b,p.gloss.r),
                                 halves(p.gloss.g,p.gloss.b),p.signs|((p.sun<0.?p.glossSign:f32tof16(p.sun))<<16)));
        target.Store(total*16+k*4,p.distances);
    }else{
        // Pack the three planes consecutively. The presentation pages split
        // this linear stream at an aligned texel boundary, never a camera ray.
        uint at=k*4,plane=total*4;
        uint depth=p.distances;
        if(p.sun>=0.)depth=halves(p.depth.x,(p.depth.y>0.?-1.:-3.)-saturate(p.sun));
        target.Store(at,radiance(p.light));
        target.Store(at+plane,radiance(p.gloss));
        target.Store(at+plane*2,depth);
    }
}
