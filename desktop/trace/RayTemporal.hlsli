// Native lighting history is independent of the client's display filter.
// The first 64 bytes store the previous eye and its three projection axes.
// Two uint4 records per pixel carry independent glass and opaque depths,
// identities, normals, exposure counts and linear-light radiance.
uint identifier(Surface m) {
    uint2 xy=uint2(round(saturate(projectNormal(m.geo))*255.));
    return xy.x|(xy.y<<8)|(mixbits(m.identity)<<16);
}
uint addressOf(uint k) { return 64+32*k; }

float3 oldDiffuse(uint4 data) { return float3(pair(data.x),pair(data.y).x); }
float3 oldGloss(uint4 data) { return float3(pair(data.y).y,pair(data.z)); }

struct Estimate {
    float3 light;
    float sun, count;
};
Estimate transfer(float3 offset,float3 normal,uint tag,bool glossy,float roughness) {
    Estimate value=(Estimate)0;
    // This shader uses projective eye depth, never radial distance.
    float3 move=eye.xyz-asfloat(previous.Load3(0));
    float3 right=asfloat(previous.Load3(16));
    float3 top=asfloat(previous.Load3(32));
    float3 ahead=asfloat(previous.Load3(48));
    float3 site=offset+move;
    float z=dot(site,ahead);
    if(z<=.001)return value;
    float2 xy=float2(dot(site,right),dot(site,top))/(z*float2(dot(right,right),dot(top,top)));
    if(any(abs(xy)>1.))return value;
    float2 centre=(xy*.5+.5)*film.xy-.5;
    int2 base=int2(floor(centre));
    float footprint=2.*length(top)*z/film.y;
    // Radiance on a mirror belongs to a direction as well as a point.
    // A turn in place preserves it. Off-axis translation generally does not.
    float maxAge=18.;
    if(glossy) {
        float shift=length(cross(normalize(offset),normalize(site)));
        float radius=3.*footprint/z+.29*roughness*roughness;
        maxAge=lerp(5.,10.,roughness)*(1.-smoothstep(.18*radius,radius,shift));
        if(maxAge<.05)return value;
    }
    float count=0.;
    [unroll] for(int j=0;j<2;j++) [unroll] for(int i=0;i<2;i++) {
        int2 q=base+int2(i,j);
        if(any(q<0)||any(q>=int2(film.xy)))continue;
        uint at=addressOf(q.x+q.y*uint(film.x));
        uint4 meta=previous.Load4(at+16);
        uint id=glossy?meta.z:meta.y;
        if((id>>16)!=(tag>>16))continue;
        float3 g=normalize(octahedron(float2(id&255,(id>>8)&255)/127.5-1.));
        float match=dot(normal,g);
        if(match<.93)continue;
        float priorZ=glossy?pair(meta.x).y:pair(meta.x).x;
        if(priorZ<=.001||abs(priorZ-z)>.002+footprint*12.+z*.0009)continue;
        float2 ndc=(q+.5)*2./film.xy-1.;
        float3 donor=priorZ*(ahead+right*ndc.x+top*ndc.y);
        float error=abs(dot(normal,donor-site));
        // Allow half-float depth rounding but reject another object on
        // the same ray, even if it shares both the paint and the normal.
        float tolerance=.00082+z*.00055+footprint*.21;
        if(error>=tolerance*2.)continue;
        float2 w=saturate(1.-abs(q-centre));
        float weight=w.x*w.y*smoothstep(.93,.995,match)*(1.-smoothstep(tolerance,tolerance*2.,error));
        uint4 data=previous.Load4(at);
        value.light+=weight*(glossy?oldGloss(data):oldDiffuse(data));
        value.count+=weight*(glossy?pair(meta.w).y:pair(meta.w).x);
        value.sun+=weight*asfloat(data.w);
        count+=weight;
    }
    if(count<.14)return (Estimate)0;
    value.light/=count;value.sun/=count;
    value.count=min(value.count,maxAge*count);
    return value;
}

void integrate(uint k,float3 ray,float2 depths,uint2 tags,float3 matteNormal,float3 mirrorNormal,
               float roughness,inout float3 lit,inout float3 shine,inout float sun) {
    if(k==0) {
        history.Store3(0,asuint(eye.xyz));
        history.Store3(16,asuint(across.xyz));
        history.Store3(32,asuint(up.xyz));
        history.Store3(48,asuint(forward.xyz));
    }
    uint at=addressOf(k);
    float2 age=0.;
    lit=min(lit,4.);shine=min(shine,4.);
    if(film.w>0.) {
        uint4 prior=previous.Load4(at);
        age=min(pair(previous.Load(at+28)),254.);
        lit=lerp(oldDiffuse(prior),lit,1./(1.+age.x));
        shine=lerp(oldGloss(prior),shine,1./(1.+age.y));
        sun=lerp(asfloat(prior.w),sun,1./(1.+age.x));
    }else if(film.w<0.) {
        float3 slope=ray/max(.0001,dot(ray,forward.xyz));
        if(depths.x>0.) {
            Estimate a=transfer(depths.x*slope,matteNormal,tags.x,false,0.);
            age.x=a.count;
            lit=lerp(a.light,lit,1./(1.+a.count));
            sun=lerp(a.sun,sun,1./(1.+a.count));
        }
        if(depths.y>0.) {
            Estimate b=transfer(depths.y*slope,mirrorNormal,tags.y,true,roughness);
            age.y=b.count;
            shine=lerp(b.light,shine,1./(1.+b.count));
        }
    }
    history.Store4(at,uint4(halfPair(lit.r,lit.g),halfPair(lit.b,shine.r),halfPair(shine.g,shine.b),asuint(sun)));
    history.Store4(at+16,uint4(halfPair(depths.x,depths.y),tags,halfPair(age.x+1.,age.y+1.)));
}
