// One pixel per native camera ray. Keep the metre depth for both surfaces:
// the pane and the desk seen through it usually have different depths.
export const hardwareLight=`
 uniform highp sampler2D rayDiffuse,rayReflection,raySun;
 uniform mat4 rayProject;
 uniform vec3 rayEye,rayChart;
 uniform vec4 rayWorld[2],rayBasis[2],rayArms[2];
 uniform float rayConfidence,rayMargin;
 uniform int raySize;
 vec4 cameraLight(sampler2D imageMap,vec3 site,bool direct,out float sun){
  sun=-1.;
  if(rayConfidence<=0.)return vec4(0.);
  vec4 p=rayProject*vec4(site,1.);
  vec2 uv=(p.xy/max(.01,p.w))*.5+.5;
  ivec2 size=ivec2(rayChart.xy);
  ivec2 chart=ivec2(0,int(rayChart.z));
  vec2 padding=vec2(rayMargin,0.);
  vec2 pixel=uv*(vec2(size)-2.*padding)+padding;
  vec2 centre=pixel-.5;
  // The projected depth of the floor can vary by many centimetres within
  // a pixel. Interpolate reciprocal depth in the ray camera's pixel space,
  // including while the display camera is turning away from the last trace.
  vec2 dx=dFdx(centre),dy=dFdy(centre);
  float det=dx.x*dy.y-dx.y*dy.x;
  float inv=1./max(.01,p.w);
  vec2 slope=vec2(dy.y,-dy.x)*dFdx(inv)+vec2(-dx.y,dx.x)*dFdy(inv);
  slope=abs(det)>.0001?slope/det:vec2(0.);
  if(p.w<.01||any(lessThanEqual(pixel,vec2(0.)))||any(greaterThanEqual(pixel,vec2(size))))return vec4(0.);
  vec4 sum=vec4(0.);
  vec2 visibility=vec2(0.);
  ivec2 base=ivec2(floor(centre));
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
   ivec2 q=base+ivec2(i,j);
   if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,size)))continue;
   vec2 delta=vec2(q)-centre;
   vec2 w=max(vec2(0.),1.-abs(delta));
   float depth=1./max(.0001,inv+dot(slope,delta));
   vec4 sample0=texelFetch(imageMap,q+chart,0);
   // Half-depth error and the raster centroid of a partly covered pixel.
   float tol=.0031+.00123*depth+.31*min(.025*depth,abs(depth-p.w));
   float error=abs(sample0.a-depth);
   float support=w.x*w.y*(1.-smoothstep(tol,tol*2.73,error))*step(.001,sample0.a);
   sum+=vec4(sample0.rgb,1.)*support;
   if(direct){
    float lit=texelFetch(raySun,q+chart,0).r;
    if(lit>=0.)visibility+=vec2(lit,1.)*support;
   }
  }
  // The raster pass also captures moving people, trains and cars.
  if(visibility.y>.073)sun=visibility.x/visibility.y;
  vec2 travel=abs(pixel-padding-gl_FragCoord.xy);
  // Recently revealed points may have been hidden behind a post or eave.
  // Gather only diffuse light on the projected plane. Never borrow a
  // reflection or direct shadow from another point.
  if(direct&&sum.a<.6&&abs(det)>.0001&&p.w>.1&&length(travel)>1.){
   sun=-1.;
   vec4 gathered=vec4(0.);
   vec2 dir=vec2(1.,0.);
   float radius=clamp(.88*float(size.y)*inv,10.,240.);
   // A spiral avoids repeating a sharp occluder outline at each search radius.
   for(int k=1;k<=20;k++){
    dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float stepSize=1.+radius*float(k*k)*.0025;
    ivec2 q=ivec2(floor(pixel+dir*stepSize));
    if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,size)))continue;
    float predicted=1./max(.0001,inv+dot(slope,vec2(q)-centre));
    vec4 nearLight=texelFetch(imageMap,q+chart,0);
    float error=abs(nearLight.a-predicted);
    float tol=.001+.00065*predicted;
    if(nearLight.a<.01||error>tol*2.||abs(predicted-p.w)>.91)continue;
    float w=(1.-smoothstep(tol,tol*2.,error))/(1.+stepSize*.012);
    gathered+=vec4(nearLight.rgb,1.)*w;
    if(gathered.a>2.)break;
   }
   if(gathered.a>.01){
    float blend=(1.-sum.a)*.92*(1.-exp(-1.55*gathered.a));
    sum+=vec4(gathered.rgb/gathered.a,1.)*blend;
   }
  }
  // An edge of the old camera can bisect a wall in the new view. Fade
  // only the light contribution, over less than a pixel at rest.
  vec2 feather=clamp(.6*travel,vec2(.25),max(vec2(.25),.055*vec2(size)));
  vec2 border=smoothstep(vec2(0.),feather,min(pixel,vec2(size)-pixel));
  float support=smoothstep(.065,.818,sum.a)*min(border.x,border.y);
  // The orbit camera translates as it turns. An old reflection belongs
  // to a particular viewing direction; indirect light tolerates more shift.
  float alignment=dot(normalize(site-rayEye),normalize(site-cameraPosition));
  support*=direct?smoothstep(.69,.97,alignment):smoothstep(.95,.999,alignment);
  return vec4(sum.rgb/max(.001,sum.a),support*rayConfidence);
 }
 // The views have different optical centres. Select the arm nearest the
 // current eye first, then the face pointing at the surface. The ordinary
 // dominant-axis cube lookup alone would miss the camera side of a gate.
 vec4 faceLight(sampler2D imageMap,vec3 site,vec3 normal,vec4 origin,vec2 basis,
                vec4 arms,int face,bool direct,bool borrow,out float sun){
  sun=-1.;
  vec3 x=vec3(basis.x,0.,basis.y),z=vec3(-basis.y,0.,basis.x),y=vec3(0.,1.,0.);
  vec3 forward,right,up=y;
  float arm=0.;
  if(face==0){forward=x;right=-z;arm=arms.x;}
  else if(face==1){forward=-x;right=z;arm=arms.y;}
  else if(face==2){forward=y;right=x;up=-z;}
  else if(face==3){forward=-y;right=x;up=z;}
  else if(face==4){forward=z;right=x;arm=arms.z;}
  else{forward=-z;right=-x;arm=arms.w;}
  vec3 d=site-origin.xyz+arm*forward,view=site-cameraPosition;
  float major=dot(d,forward);
  vec2 st=vec2(dot(right,d),dot(up,d));
  if(major<=.012||max(abs(st.x),abs(st.y))>major||dot(d,normal)*dot(view,normal)<=0.)return vec4(0.);
  float radius=length(d);
  st/=major;
  const int side=1024;
  const float pixel=2./float(side);
  vec2 centre=(st+1.)/pixel-.5;
  ivec2 offset=ivec2((face%3)*side,(face/3)*side+int(origin.w));
  ivec2 base=ivec2(floor(centre));
  float plane=dot(normal,d);
  if(abs(plane)<.0001)return vec4(0.);
  float inv=1./major;
  vec2 slope=vec2(dot(normal,right),dot(normal,up))*(pixel/plane);
  float alignment=dot(d/radius,normalize(view));
  // A diffuse return is view independent; a mirror return isn't.
  float direction=direct?1.:smoothstep(.949,.9998,alignment);
  if(direction<=0.)return vec4(0.);
  vec4 sum=vec4(0.);
  vec2 light=vec2(0.);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
   ivec2 corner=base+ivec2(i,j);
   ivec2 q=clamp(corner,ivec2(0),ivec2(side-1));
   vec2 delta=vec2(q)-centre,uv=st+delta*pixel;
   float predicted=sqrt(1.+dot(uv,uv))/max(.0001,inv+dot(delta,slope));
   vec2 w=max(vec2(0.),1.-abs(vec2(corner)-centre));
   vec4 hit=texelFetch(imageMap,offset+q,0);
   float tol=.0024+.00092*predicted;
   float support=w.x*w.y*(1.-smoothstep(tol,2.65*tol,abs(hit.a-predicted)))*step(.001,hit.a);
   sum+=vec4(hit.rgb,1.)*support;
   if(direct){
    float lit=texelFetch(raySun,offset+q,0).r;
    if(lit>=0.)light+=vec2(lit,1.)*support;
   }
  }
  if(light.y>.073)sun=light.x/light.y;
  // On a newly visible wall the old eye may have seen a gatepost. Intersect
  // a small neighbourhood with this same plane in the original face. Only
  // borrow diffuse return, never another surface's sun or reflection.
  if(direct&&borrow&&sum.a<.62&&radius<55.){
   vec2 dir=vec2(.70710678);
   vec4 gathered=vec4(0.);
   float reach=clamp(.47/(major*pixel),4.,99.);
   for(int k=1;k<=16;k++){
    dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float stepSize=1.+reach*(float(k*k)/256.);
    ivec2 q=ivec2(floor(centre+.5+dir*stepSize));
    if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(side))))continue;
    vec2 delta=vec2(q)-centre,uv=st+delta*pixel;
    float predicted=sqrt(1.+dot(uv,uv))/max(.0001,inv+dot(delta,slope));
    vec4 hit=texelFetch(imageMap,offset+q,0);
    float tol=.001+.00065*predicted;
    float error=abs(hit.a-predicted);
    if(hit.a<.01||error>2.*tol||abs(predicted-radius)>.62)continue;
    gathered+=vec4(hit.rgb,1.)*((1.-smoothstep(tol,2.*tol,error))/(1.+.03*stepSize));
    if(gathered.a>2.)break;
   }
   if(gathered.a>.01){
    float blend=(1.-sum.a)*.9*(1.-exp(-1.47*gathered.a));
    sum+=vec4(gathered.rgb/gathered.a,1.)*blend;
   }
  }
  return vec4(sum.rgb/max(.001,sum.a),direction*smoothstep(.045,.77,sum.a));
 }
 vec4 projectedLight(sampler2D imageMap,vec3 site,bool direct,out float sun){
  vec3 n=cross(dFdx(site),dFdy(site));
  n/=max(1.e-12,length(n));
  vec4 result=cameraLight(imageMap,site,direct,sun);
  for(int i=0;i<2;i++){
   vec4 origin=rayWorld[i];
   if(result.a>.998||origin.w<0.)break;
   vec4 basis=rayBasis[i];
   vec3 d=site-origin.xyz;
   vec3 local=vec3(dot(d.xz,basis.xy),d.y,dot(d.xz,vec2(-basis.y,basis.x)));
   vec3 a=abs(local);
   int central=a.x>=a.y&&a.x>=a.z?(local.x>0.?0:1):
       a.y>=a.z?(local.y>0.?2:3):(local.z>0.?4:5);
   // The nearest arm covers the front cone. Outside it choose the
   // dominant face, which covers the point even with a zero-length arm.
   int face=int(basis.z);
   vec4 arms=rayArms[i];
   bool alongX=face<2;
   float axial=alongX?local.x:local.z;
   float forward=(face==0||face==4?axial:-axial)+(alongX?(face==0?arms.x:arms.y):(face==4?arms.z:arms.w));
   if(max(a.y,alongX?a.z:a.x)>forward)face=central;
   float visibility;
   vec4 outside=faceLight(imageMap,site,n,origin,basis.xy,arms,face,direct,i==0,visibility);
   float weight=outside.a*(1.-result.a);
   if(weight<=.001)continue;
   float blend=weight/(result.a+weight);
   result.rgb=mix(result.rgb,outside.rgb,blend);
   if(visibility>=0.)sun=sun<0.?visibility:mix(sun,visibility,blend);
   result.a+=weight;
  }
  return result;
 }
 vec4 projectedLight(sampler2D imageMap,vec3 site){
  float unused;
  return projectedLight(imageMap,site,false,unused);
 }
`;
