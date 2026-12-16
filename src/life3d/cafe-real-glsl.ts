// Material response, not a post filter. Every write is scoped in loaded-world metres.
export const materialPrelude=`
uniform sampler2D crAtlas,crShadow;
uniform float crEnable,crCanopyDamp,crCanopyRun;
const float CR_PI=3.141592653589793;
float crMetalDistance(vec2 w){
  float x=w.x,y=w.y;
  float a=min(abs(x-28.934),min(abs(x-30.328),abs(x-31.733)));
  float b=min(abs(x-33.727),min(abs(x-34.861),min(abs(x-36.003),abs(x-37.134))));
  float c=min(abs(x-31.939),min(abs(x-32.747),abs(x-33.547)));
  float h=min(min(abs(y-.663),abs(y-.619)),min(abs(y-2.843),abs(y-2.824)));
  float dh=min(abs(y-2.274),abs(y-2.747));
  return min(min(a,b),min(c,min(h,dh)+.002));
}


float crBox(float a,float lo,float hi,float soft){
  return smoothstep(lo-soft,lo+soft,a)*(1.-smoothstep(hi-soft,hi+soft,a));
}
float crBell(float a){return exp(-a*a);}
float crLine(float a,float w,float aa) {
  return 1.-smoothstep(w*.48,w+max(.00055,aa*.82),abs(a));
}
float crRepeat(float v,float period){return (fract(v/period+.5)-.5)*period;}
vec3 crFresnel(vec3 f0,float h){
  float x=1.-clamp(h,0.,1.);float x2=x*x;return f0+(1.-f0)*x2*x2*x;
}
vec3 crKnee(vec3 c,float pivot){
  float m=max(c.r,max(c.g,c.b));
  if(m>pivot)c*= (pivot+(1.-pivot)*(1.-exp(-(m-pivot)/(1.-pivot))))/m;
  return max(c,vec3(0.));
}
vec3 crTile(vec2 q,vec2 tile){
  // An 8 texel guard-band surrounds each independently wrapping tile.
  // Sample with derivatives before fract() to make tile changes and mips stable.
  const float k=.46875;
  return textureGrad(crAtlas,tile*.5+vec2(.015625)+fract(q)*k,dFdx(q)*k,dFdy(q)*k).rgb;
}
void crLightTerms(vec3 L,vec3 n,vec3 V,vec3 intensity,vec3 albedo,vec3 f0,float rough,
  inout vec3 diffuse,inout vec3 glint){
  float nl=max(0.,dot(n,L)),nv=max(.04,dot(n,V));
  vec3 h=normalize(L+V);
  float nh=max(0.,dot(n,h)),vh=max(.0,dot(V,h));
  float alpha=max(.040,rough*rough);
  float a2=alpha*alpha;
  float f=(nh*nh)*(a2-1.)+1.;
  float D=a2/(CR_PI*f*f);
  float vis=.5/max(.001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
  vec3 F=crFresnel(f0,vh);
  diffuse+= intensity*(nl/CR_PI)*(1.-F)*albedo;
  glint+=intensity*F*min(1.65,D*vis*nl);
}
void crLit(float shadow,vec3 source,vec3 radiance,float radius,vec3 p,vec3 n,vec3 V,
  vec3 albedo,vec3 f0,float rough,inout vec3 diffuse,inout vec3 glint){
  vec3 toward=source-p;
  float rr=dot(toward,toward);
  float cutoff=1.-smoothstep(20.,96.,rr);
  float areaSoft=max(rough,min(.42,1.38*radius/sqrt(rr+radius*radius)));
  crLightTerms(toward*inversesqrt(max(.0001,rr)),n,V,radiance*shadow*cutoff/(rr+radius*radius),
    albedo,f0,areaSoft,diffuse,glint);
}
vec3 crNormal(vec3 normal,vec3 maps,float bump,float horizontal){
  vec3 t=normalize(vec3(1.,0.,0.)-normal*normal.x+vec3(0.,0.,.00014));
  vec3 b=mix(normalize(cross(normal,t)),normalize(cross(t,normal)),horizontal);
  vec2 perturb=(maps.xy*2.-1.)*bump;
  return normalize(normal+perturb.x*t+perturb.y*b);
}

// Rain shop: surface-space light transport, not a frame-wide grade.
// R: diffuse accessibility. GB: sqrt(linear incident radiance / 6) for interior and canopy.
uniform sampler2D crTransfer;
uniform float crTransferReady;
vec3 crIrrad(vec2 uv){
  vec3 e=texture2D(crTransfer,uv).rgb;
  return vec3(e.r,e.gb*e.gb*6.);
}
float crMask(float x,float a,float b,float s){return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x));}
float crPool(vec2 xy){return exp2(-dot(xy,xy));}
float crPhase(vec2 p,vec2 size){return min(abs(crRepeat(p.x,size.x)),abs(crRepeat(p.y,size.y)));}

`;
export const materialBody=`
if(crEnable>.5&&site.x>26.4&&site.x<39.1&&site.z>-12.9&&site.z<2.33&&site.y>-.085&&site.y<3.59){
  vec3 p=site;
  float span=crBox(p.x,28.03,37.2,.58);
  float nearFloor=crBox(p.z,-4.77,1.68,.5);
  float wallLine=crBox(p.z,-4.744,-4.64,.09);
  float entryHeight=crBox(p.y,.10,2.94,.16);
  vec3 undercoat=outgoingLight;
  vec3 d=diffuseColor.rgb;
  float lx=span;
  #if CR_SLOT == 2
    // This receives original Glass only. The existing facade
    // and its opposite-building probe remain. This is not a new mirror pass.
    float pane=span*crBox(p.z,-4.771,-4.714,.009)*entryHeight*step(.96,abs(N.z))*step(-4.69,cameraPosition.z);
    if(pane>.001){
      float nv=max(.0,abs(dot(N,V)));
      float f=crFresnel(vec3(.0408),nv).x;
      float fresnel=2.*f/(1.+f);
      float left=crBox(p.x,28.94,31.72,.016);
      float right=crBox(p.x,33.74,37.12,.016);
      float edgeD=min(min(abs(p.x-28.94),abs(p.x-31.72)),min(abs(p.x-33.74),abs(p.x-37.12)));
      float edge=exp2(-edgeD*98.);
      float dirt=smoothstep(.55,.83,grain(p.xy*vec2(2.6,12.8)))*(1.-smoothstep(.72,1.08,p.y))*(left+right);
      vec2 g=p.xy*vec2(39.,8.5);
      vec2 id=floor(g);g.y+=rnd(vec2(id.x,.17))*14.+clock*(.28+rnd(vec2(id.x,4.))*.59);
      float hash=rnd(floor(g));
      vec2 cell=fract(g)-.5;
      cell.x+=.031*sin(cell.y*11.+hash*19.);
      float aa=max(.005,abs(fwidth(cell.x))*.49);
      float drip=(1.-smoothstep(.018,.062+aa,abs(cell.x)))*smoothstep(-.11,-.03,cell.y)*
        (1.-smoothstep(.14,.49,cell.y))*smoothstep(.91,.99,hash);
      float bead=1.-smoothstep(.055,.138+aa,length(cell*vec2(1.,3.9)-vec2(0,.19)));
      float wetGlass=wet*(1.-.94*smoothstep(1.27,2.54,p.y));
      // Existing scoped sky/scene-probe reflection stays in the glass base.
      vec3 enamel=mix(undercoat*vec3(.79,.92,1.065),undercoat,.43)+vec3(.019,.027,.041)*edge*.64;
      vec3 lit=enamel;

      lit+=wetGlass*vec3(.28,.39,.52)*(.72*bead*smoothstep(.88,.99,hash)+.40*drip)*
        (.35+.65*grain(p.xy*vec2(2.7,4.1)));
      outgoingLight=mix(undercoat,crKnee(lit,.86),pane);
      float bloomWindow=(1.-nv)*exp2(-abs(p.y-2.70)*1.8);
      // Mild angular tint models coated glass. Double-interface Fresnel is
      // still the driver; neither rain nor a floor lobe can make it opaque.
      float response=.026+fresnel+.034*dirt+.026*bloomWindow+.056*wetGlass*drip;
      diffuseColor.a=mix(diffuseColor.a,clamp(response,.077,.88),pane);
    }
  #elif CR_SLOT == 4
  float xGate=crBox(p.x,28.79,37.30,.31);
  float scope=xGate*crBox(p.z,-12.3,-4.79,.18)*
    crBox(p.y,.079,3.19,.175)*step(-4.72,cameraPosition.z);
  if(scope>.0002){
    float drySide=step(.53,N.y);
    vec2 planarM=mix(p.xy,p.xz,drySide);
    vec3 map=crTile(planarM*vec2(1.07,1.23),vec2(.5,.5));
    float aa=1.-smoothstep(.007,.062,length(fwidth(planarM)));
    vec3 normalTerm=crNormal(N,map,aa*.95,drySide);
    float dampFront=1.-smoothstep(.26,2.4,abs(p.z+4.78));
    vec3 lightAlbedo=diffuseColor.rgb;
    // The same actual window rectangles as the original facade. Diffuse sky
    // and sky-lights bounce, not a false sun coming through a shaded side.
    float openingLeft=crBox(p.x,28.94,31.72,.30);
    float openingDoor=crBox(p.x,31.958,33.52,.215);
    float openingRight=crBox(p.x,33.74,37.12,.27);
    float frameLight=max(openingDoor,max(openingLeft,openingRight));
    float windowDay=exp2(-abs(p.z+4.82)*.49)*(.40+.6*frameLight);
    vec3 diffuseSky=vec3(.35,.45,.56)*windowDay*(1.-night)*lightAlbedo*
      (max(0.,dot(normalTerm,normalize(vec3(.23,.39,.85))))*.88+.16);
    // Authored interior pendants at z≈-10.4; locally split the lit counter and
    // unlit wood columns. Use actual source visibility for primary emission.
    vec3 nightD=vec3(0.),nightS=vec3(0.);
    float counter=smoothstep(-10.4,-9.65,p.z)*crBox(p.y,.69,1.26,.18);
    float fr=.032;
    float grainDirection=grain(vec2(p.x*.73,p.z*94.7+p.y*7.9))-.5;
    float rough=surface>=0&&surface<=2?.41:.68;
    if(rough<.5){lightAlbedo*=1.+.36*grainDirection*aa;fr=.056;}
    vec3 color=vec3(1.31,.75,.414);
    crLit(1.,vec3(31.95,2.351,-10.41),color,.41,p,normalTerm,V,lightAlbedo,vec3(fr),rough,nightD,nightS);
    crLit(1.,vec3(33.86,2.351,-10.41),color,.41,p,normalTerm,V,lightAlbedo,vec3(fr),rough,nightD,nightS);
    crLit(1.,vec3(35.64,2.351,-10.41),color,.41,p,normalTerm,V,lightAlbedo,vec3(fr),rough,nightD,nightS);
    float contact=1.-.24*crBell((p.y-.128)/.052)-.17*counter;
    vec3 warm=(nightD+nightS)*(night+.24)+
      lightAlbedo*color*(.094+.15*dampFront)*night;
    vec3 intermediate=outgoingLight*(1.-.45*night-.15*dampFront)+diffuseSky+warm;
    vec3 result=crKnee(intermediate*contact,.79);
    outgoingLight=mix(outgoingLight,result,scope*.87);
  }

  float trimScope=crBox(p.x,31.915,33.573,.016)*crBox(p.z,-4.745,-4.696,.025)*crBox(p.y,.118,2.795,.02);
  float trimTint=smoothstep(.006,.052,d.b-d.r)*(1.-smoothstep(.13,.23,d.b));
  float trimLine=crLine(crMetalDistance(p.xy),.0085,length(fwidth(p.xy)));
  outgoingLight+=trimScope*trimTint*trimLine*
    mix(vec3(.061,.092,.135),vec3(.164,.098,.051),night)*(.45+.55*abs(N.z));

  #else
    float floorFacing=step(.46,N.y);
    float deck=floorFacing*crBox(p.y,-.071,.181,.013)*nearFloor;
    float side=crBox(p.y,-.064,.206,.018)*
      (1.-smoothstep(.013,.089,abs(p.z+2.795)));
    float facadeArea=wallLine*crBox(p.y,-.051,3.22,.16)*step(abs(N.y),.91);
    float floorType=step(p.y,.025)*step(-2.742,p.z);
    vec2 q=floorFacing>.0?p.xz:p.xy;
    vec3 maps,albedo=d,f0=vec3(.0376);
    float bump,wetting,ra,smallPattern=1.,shade=1.;
    float nearAA=length(fwidth(q));
    float crisp=1.-smoothstep(.009,.049,nearAA);

    #if CR_SLOT == 0
      float section=smoothstep(-4.30,-3.51,p.z);
      float gutter=crBell((p.z+2.634)/.147);
      float level=grain(p.xz*vec2(2.4,3.93));
      float variation=grain(p.xz*vec2(.77,1.64)+vec2(7.1,16.5));
      maps=crTile(p.xz*(1./.94),floorType>.5?vec2(0.,.5):vec2(.5,.5));
      vec2 lowUv=p.xz*vec2(.73,1.35)+vec2(maps.b*.11,0.);
      float water=.61*grain(lowUv)+.39*variation+.24*gutter;
      wetting=wet*mix(section,1.,floorType)*smoothstep(.27,.68,water);
      float glaze=smoothstep(.64,.78,water)*wet*floorType;
      float steep=glaze*(.53+.47*smoothstep(.39,.71,level));
      float surfaceCut=floorType*(1.-smoothstep(.02,.14,abs(p.z+2.82)));
      ra=mix(mix(.74,.88,maps.b),.15+.14*(1.-glaze),wetting);
      f0=mix(f0,vec3(.0204),steep);
      float div=crRepeat(p.x,1.),str=crRepeat(p.z+4.46,.8);
      float seam=crLine(min(abs(div),abs(str)),.006,nearAA);
      float edge=crLine(min(abs(div+.014),abs(str-.012)),.008,nearAA)*(1.-seam);
      smallPattern=mix(1.-.42*seam+.15*edge,(.88+.255*level)*(1.-.25*gutter),floorType);
      lx*=max(deck,side)*(1.-.28*surfaceCut);
      bump=crisp*mix(1.34,2.74,floorType)*(1.-.77*wetting);
      albedo*=mix(vec3(1.045,1.009,.953),vec3(.99,1.01,1.06),floorType)*
        (1.-.44*wetting)*(1.+(.48+.28*floorType)*(maps.b-.5)*crisp);
    #elif CR_SLOT == 1
      float masonry=1.-smoothstep(.57,.70,p.y);
      #if CR_ADDED == 1
        masonry=.0;
      #endif
      maps=crTile(q*(1./.94),masonry>.55?vec2(0.,0.):vec2(.5,.5));
      lx*=max(facadeArea,floorFacing*wallLine*crBox(p.y,.57,.75,.059));
      // NO second grout drawing. A3 already authors the visible joints.
      // These same cell IDs vary the material across the existing brick field.
      float clayRow=floor((p.y-.163)/.116);
      float clayCol=floor((p.x+.154*mod(clayRow,2.))/.308);
      float uniformFired=rnd(vec2(clayCol,clayRow)+vec2(11.7,-2.3));
      float scale=grain(p.xy*vec2(8.,4.3));
      vec3 brickTone=mix(vec3(.82,.83,.85),vec3(1.14,1.07,1.02),uniformFired);
      float salt=smoothstep(.53,.82,grain(p.xy*vec2(26.,7.)))*exp2(-max(0.,p.y-.115)*7.4);
      float damp=wet*crBox(p.y,-.09,1.13,.3)*(.40+.60*grain(vec2(p.x*19.9,p.y*1.22)));
      ra=mix(.79,.46+.21*scale,masonry)*(1.-.17*damp);
      wetting=damp*.46;
      bump=(.99+.44*masonry)*crisp;
      shade=1.-.56*exp2(-max(0.,p.y-.136)*24.)-.11*exp2(-max(0.,p.y-.174)*6.1);
      albedo*=vec3(1.035,.976,.92)*(1.-.23*damp)*
        (1.+(maps.b-.51)*(.23+.22*masonry)*crisp+(scale-.51)*.216);
      albedo*=mix(vec3(1.),brickTone,masonry*.65);
      smallPattern=1.+.148*salt-.066*masonry;
    #else
      lx*=wallLine*entryHeight;
      maps=crTile(q*vec2(1.8,2.9),vec2(.5,0.));
      float br=grain(vec2(q.x*.93,q.y*102.))-.5;
      float nSeal=0.;
      #if CR_ADDED == 1
        nSeal=step(max(d.r,max(d.g,d.b)),.073);
      #endif
      ra=mix(.27+(maps.b-.5)*.25+(br*.076),.61,nSeal);
      f0=mix(vec3(.057,.086,.108),d*.65+.13,.46)*(1.-.38*nSeal);
      wetting=wet*.26;
      bump=.82*crisp;
      smallPattern=1.+(maps.b-.5)*.18;
    #endif
    if(lx>.001){
      vec3 nn=crNormal(N,maps,bump,floorFacing);
      vec4 vv=texture2D(crShadow,vec2((p.x-26.)/14.,(2.-p.z)/7.));
      vec3 deltaD=vec3(0.),deltaS=vec3(0.);
      d=albedo;
      CR_LAMPS
      float ambient=.46+.54*mix(1.,vv.r,floorFacing);
      vec3 outdoors=mix(vec3(.135,.172,.243),vec3(.70,.79,.91),1.-night);
      vec3 body=outdoors*d*ambient*(.59+.42*max(0.,nn.y))+
        deltaD*night*(.45+.55*ambient);
      // A3's directional daylight and shadows stay at the very same sun
      // pose. Only surfaces here redistribute color and microfacet shine.
      vec3 stable=undercoat*(.98+.31*(maps.b-.50)*crisp)*(1.-.20*wetting);
      #if CR_SLOT == 0
        float wallFoot=crBox(p.x,28.45,37.55,.42)*crBox(p.z,-4.754,-3.85,.31);
        float seam=exp2(-max(0.,p.z+4.658)*22.);
        float feather=exp2(-max(0.,p.z+4.658)*7.0);
        float threshold=1.-crBox(p.x,31.962,33.518,.13)*.64;
        shade*=1.-(1.-floorType)*wallFoot*threshold*(.40*seam+.16*feather);
        shade*=1.-.22*(1.-vv.r)*(1.-floorType);
        float remap=night*mix(.14,.46+.18*wetting,floorType)+(1.-night)*(.17+.18*wetting);
        body=mix(stable,body,remap);
        vec3 head=vec3(1.,.590,.294)*crBell((p.x-33.)/.76)*
          crBell((p.z+3.03)/.68)*vv.g;
        vec3 path=vec3(1.,.70,.36)*crBell((p.x-28.)/1.12)*
          crBell((p.z+1.81)/1.54)*vv.b;
        // Fall-off around fixtures with visibility from the real geometry.
        // Preserve the dry grain; separate wet reflectors from lit body color.
        body+=night*(head*.102+path*.046)*(vec3(.19)+d*.56)*(ambient+.34*wetting);
      #elif CR_SLOT == 1
        body=mix(stable,body,.25+.32*night);
        float centralCone=crBell((p.x-33.)/1.52)*crBell((p.y-1.73)/1.67);
        float pin=crBell((p.x-37.04)/.76)*crBell((p.y-1.53)/.70);
        body+=night*(centralCone*.21+pin*.105)*vec3(1.,.624,.306)*d;
        float frameShadow=crBell((p.x-31.78)/.060)+crBell((p.x-33.674)/.060)+
          crBell((p.x-28.91)/.086)+crBell((p.x-37.14)/.093);
        body*=1.-.23*min(1.,frameShadow)*(1.-.38*night);
      #else
        body=mix(stable,body,.41+.16*night);
        // Center-lip highlight follows existing narrow rails. The supporting
        // wide surfaces stay dark, with higher roughness at the weather seal.
        float rail=crLine(crMetalDistance(p.xy),.0068,nearAA);
        float aluEdge=.44+.56*pow(1.-max(.0,abs(dot(N,V))),2.);
        float key=.44+.56*max(
          crBell((p.x-33.)/2.63)*crBell((p.y-1.82)/.75),
          crBell((p.x-37.04)/1.37)*crBell((p.y-2.17)/.96));
        float seal=1.-smoothstep(.026,.057,max(d.r,max(d.g,d.b)));
        body+=rail*aluEdge*key*(1.-.86*seal)*
          mix(vec3(.071,.106,.148),vec3(.21,.126,.071),night);
      #endif
      body*=smallPattern*shade;
      body+=deltaS*night*(.52+.48*ambient);
      body+=(1.-night)*reflectedLight.directDiffuse*(.036+.088*crisp*max(0.,maps.b-.43))*(1.-.40*wetting);
      outgoingLight=mix(undercoat,crKnee(body,.78),lx);
    }
  #endif
}

// Meter bounded transfer fields before the normal game tone pass.
if(crTransferReady>.5&&site.x>27.25&&site.x<38.68&&site.y>=-.01&&site.y<3.51&&site.z>-13.47&&site.z<2.75){
  vec3 p=site;
  float weight=crMask(p.x,28.25,37.73,.78)*crMask(p.z,-13.48,1.78,.92)*smoothstep(.07,.79,night);
  float door=p.x-32.76;
  float interior=step(p.z,-4.78);
  float facade=step(-4.78,p.z)*step(p.z,-4.59);
  vec3 warm=vec3(1.,.448,.142);
  vec3 cold=vec3(.063,.107,.205);
  vec3 cream=vec3(1.,.622,.269);
  vec3 d=diffuseColor.rgb;
  vec3 c=outgoingLight;
  vec3 l=c;
  float ws=0.;
  #if CR_SLOT == 2
    // The pane remains a physically thin reflective layer over street.glb furniture.
    if(facade>.5&&abs(N.z)>.94&&cameraPosition.z>-4.69&&p.y<2.84){
      float grazing=pow(1.-clamp(abs(dot(N,V)),0.,1.),2.);
      float foot=exp2(-abs(p.y-.65)*2.2);
      float low=1.-smoothstep(.74,2.11,p.y);
      float shelter=crMask(p.x,29.29,36.8,.21);
      float damp=wet*(1.-shelter*(1.-low*.33));
      vec2 q=p.xy*vec2(36.,18.);
      float col=rnd(vec2(floor(q.x),3.3));q.y+=col*13.+clock*(.24+col*.93);
      vec2 cell=fract(q)-.5;float seed=rnd(floor(q));
      vec2 uv=(cell+vec2(.12*sin(seed*35.),.08*cos(seed*39.)))*vec2(.62,1.);
      float aa=clamp(length(fwidth(p.xy))*10.,.012,.17);
      float bead=(1.-smoothstep(.023,.094+aa,length(uv)))*smoothstep(.7,.96,seed);
      float streak=(1.-smoothstep(.006,.026+aa,abs(uv.x)))*smoothstep(.975,.995,seed)*smoothstep(-.26,.0,uv.y);
      // Cool booth reflection, a thin wet meniscus and fine streaks under the eave's drip edge.
      float seal=exp2(-crMetalDistance(p.xy)*67.);
      float beadTrail=smoothstep(.55,.88,grain(p.xy*vec2(83.,2.1)+vec2(13.,clock*.15)));
      float smear=grain(p.xy*vec2(6.7,1.8));
      float run=beadTrail*beadTrail*smoothstep(.38,.78,smear);
      vec3 sheen=vec3(.021,.058,.104)*(.26+.97*foot+.50*seal+.68*run);
      l=c*vec3(.28,.59,1.01)+sheen;
      float grazingLamp=crPool(vec2((p.x-32.77)*1.19,(p.y-2.26)*3.49));
      l+=vec3(.46,.209,.076)*(.22+.78*seal)*grazingLamp;
      l+=vec3(.15,.26,.42)*run*damp;
      l+=.27*damp*(bead*vec3(.66,.83,1.)+streak*vec3(.17,.3,.46));
      diffuseColor.a=clamp(diffuseColor.a+weight*(.038+.39*grazing+.17*seal+damp*(bead*.21+streak*.24+run*.08)),.06,.91);
      ws=1.;
    }
  #else
    if(interior>.5){
      // Real floor occlusion under the chairs; separate counter and back wall charts.
      float floorWeight=step(p.y,.139)*step(.7,N.y);
      float counter=crMask(p.z,-10.07,-10.01,.018)*step(.7,N.z)*step(p.y,1.09);
      float back=crMask(p.z,-13.32,-13.12,.02)*step(.7,N.z);
      vec2 uv=vec2((p.x-28.)/20.,.5+(p.z+13.6)/18.);
      uv=mix(uv,vec2(.5+(p.x-28.)/20.,.875+min(.124,p.y*.125/1.28)),counter);
      uv=mix(uv,vec2(.5+(p.x-28.)/20.,.6875+p.y*.1875/3.6),back);
      float chart=max(floorWeight,max(back,counter));
      vec3 e=crIrrad(uv);
      float pend=min(abs(p.x-31.95),min(abs(p.x-33.86),abs(p.x-35.64)));
      float pool=crPool(vec2(pend*.92,(p.z+10.4)*.78));
      float front=crPool(vec2((p.x-32.7)*.62,(p.z+6.0)*.83));
      float left=crPool(vec2((p.x-29.6)*.72,(p.z+7.43)*.76));
      float right=crPool(vec2((p.x-35.95)*.79,(p.z+6.56)*.67));
      float base=.14+.42*front+1.11*(left+right)+3.32*pool;
      float down=1.-smoothstep(2.05,2.65,p.y);
      float up=.39+.61*max(.0,N.y);
      float lambert=mix(base*down*up+.16,e.g,chart);
      float occ=mix(1.,e.r,chart);
      float sideLight=crPool(vec2((p.z+7.64)*.69,(p.y-.89)*1.08))*abs(N.x);
      float cone=crPool(vec2(pend*.99,(p.y-1.12)*1.07))*back;
      float lip=exp2(-abs(p.y-1.051)*10.)*counter;
      vec3 a=d*(cold*.42+warm*(.12+1.13*lambert+.78*sideLight)+cream*(1.28*lip+.65*cone));
      // Counter fascia and lit bar: shadowed foot, under-lip spill, diffuse lacquer.
      float counterSeam=crLine(crRepeat(p.x-.045,.185),.003,fwidth(p.x));
      float brass=exp2(-abs(p.y-.988)*93.)*counter;
      a+=cream*(brass*.38+lip*.26);
      a*=1.-.27*counterSeam*counter;
      a*=1.-.48*counter*exp2(-max(.0,p.y-.24)*6.6);
      a+=cream*.067*pool*max(.0,N.y);
      float sideTrim=crPool(vec2((p.z+7.69)*.49,(p.y-1.12)*1.81))*abs(N.x);
      a+=warm*sideTrim*.13;
      float barWash=crPool(vec2((p.x-33.9)*.34,(p.y-1.35)*1.03));
      float mugLit=crMask(p.y,.87,1.4,.14)*max(left,right);
      a+=cream*(barWash*back*.095+.22*mugLit+.06*down*sideLight);
      a+=warm*.118*pool*down;
      a*=.76+.48*max(0.,N.y)+.23*max(0.,N.z);
      a+=c*(.069+.13*(1.-chart));
      a+=warm*(.005+.072*lambert+.015*front+.017*sideLight);
      a+=cream*(.096*lip+.041*cone+.09*pool*down*up);
      a*=mix(.08,1.,occ*occ)*(.77+.23*smoothstep(.12,.29,p.y));
      if(floorWeight>.5){
        float plank=crRepeat(p.x,.19);
        float line=crLine(plank,.0036,fwidth(p.x));
        float barReflection=pow(clamp(1.-V.y,0.,1.),3.)*pool;
        a+=cream*barReflection*(.22+.34*grain(p.xz*vec2(14.4,3.9)));
        float stain=rnd(vec2(floor(p.x/.19),.39));
        float grainM=grain(p.xz*vec2(247.,3.1)+stain*13.);
        a*=(.75+.28*stain+.22*grainM)*(1.-.58*line);
      }
      l=a;ws=.97;
    }else if(facade>.5&&p.y>.11){
      vec3 e=crIrrad(vec2(.5+(p.x-28.)/20.,.5+p.y*.1875/3.6));
      float occ=mix(.21,1.,e.r);
      float kick=exp2(-abs(p.y-.62)*8.)*smoothstep(.18,.41,p.y);
      float doorL=crPool(vec2(door*.80,(p.y-1.87)*.96));
      float rake=crPool(vec2(door*.48,(p.y-2.26)*2.3));
      float rail=crLine(crMetalDistance(p.xy),.009,length(fwidth(p.xy)));
      vec3 sky=d*cold*(.5+.5*max(.0,N.y));
      l=c*vec3(.138,.207,.36)+sky+warm*(.04+d)*(.035+.15*doorL+.67*e.b+.77*rake+.28*kick);
      // Follow the actual brick courses. Do not project the glass mullions onto masonry.
      float course=floor((p.y-.163)/.116);
      float brickId=floor((p.x+.154*mod(course,2.))/.308);
      float wallGrain=grain(p.xy*vec2(30.,67.));
      float grainCoarse=grain(p.xy*vec2(6.,5.7));
      float joint=min(abs(crRepeat(p.y-.163,.116)),abs(crRepeat(p.x+.154*mod(course,2.),.308)));
      float clay=1.-smoothstep(.55,.70,p.y);
      float grout=crLine(joint,.004,length(fwidth(p.xy)));
      float stain=rnd(vec2(brickId,course));
      float lip=exp2(-abs(p.y-.62)*148.);
      float damp=wet*smoothstep(.23,.87,grain(p.xy*vec2(7.9,1.3)));
      l*=.89+.13*wallGrain+.11*grainCoarse-.14*damp;
      l*=1.+clay*(-.35*grout+.33*(stain-.5));
      l+=cream*(.058*lip+.013*clay*crLine(joint-.007,.0026,fwidth(p.x)));
      l*=1.-.49*exp2(-max(.0,p.y-.13)*13.);
      float upright=crMask(p.x,31.74,31.94,.016)+crMask(p.x,33.54,33.72,.016);
      l+=cream*.09*upright*crPool(vec2(0.,(p.y-2.2)*1.61));
      l*=1.-.48*upright*exp2(-abs(p.y-.68)*2.38);
      if(CR_SLOT==3)l+=cream*(.09+.16*doorL)*rail;
      l*=occ;
      ws=.96;
    }else if(p.y>.188&&p.z<-3.6&&p.z>-4.59){
      float key=crPool(vec2(door*.56,(p.y-2.75)*2.6));
      float shade=.11+.37*max(.0,N.y);
      float printEdge=exp2(-abs(p.y-2.218)*96.);
      l=c*(vec3(.28,.44,.63)+warm*(.16+.69*key))+
        d*(cold*shade+warm*(.17+.48*key+.27*printEdge));
      if(p.y>2.18&&p.y<2.86){
        float fabric=grain(p.xy*vec2(54.,133.));
        float seam=crLine(crRepeat(p.x,.4),.004,fwidth(p.x));
        float darkTop=exp2(-abs(p.z+4.46)*7.);
        float central=crPool(vec2((p.x-32.82)*.64,(p.y-2.40)*1.69));
        float cutoff=smoothstep(2.215,2.32,p.y);
        l*=vec3(.49,.68,.92)*(.88+.22*fabric-.34*seam-.43*darkTop);
        l+=warm*central*(d+.08)*(.62-.41*cutoff);
        l+=vec3(.062,.112,.155)*exp2(-abs(p.y-2.22)*139.)*wet;
      }
      if(p.y<1.3){
        float shadeY=.18+.79*max(.0,N.y)+.36*max(.0,-N.z);
        float rim=pow(1.-clamp(abs(dot(N,V)),0.,1.),2.);
        float logo=smoothstep(.62,.92,max(c.r,max(c.g,c.b)));
        l=c*(vec3(.16,.33,.64)+warm*(.11+1.21*shadeY+logo));
        l+=cream*rim*.11*(.24+.76*shadeY);
        l*=.48+.52*smoothstep(.12,.26,p.y);
      }
      ws=.79;
    }
    #if CR_SLOT == 0
      if(p.y<.145&&N.y>.5&&p.z>-4.76){
        vec3 e=crIrrad(vec2((p.x-27.)/12.,(p.z+5.)/16.));
        float road=step(p.y,.025);
        float contact=mix(.14,1.,e.r);
        // Shadows are from the actual railing, threshold, chairs and feet of the A-board.
        vec3 sky=cold*(vec3(.16)+d*.65)*contact;
        float slant=smoothstep(-4.16,-3.27,p.z);
        float entrance=crPool(vec2(door*.8,(p.z+4.1)*.86));
        float washed=.25+.75*(1.-wet*slant*.85);
        float granule=grain(p.xz*vec2(107.,134.));
        float ash=grain(p.xz*vec2(12.4,8.52));
        vec3 irradiance=warm*(e.b*.48+e.g*1.05)+cream*(.12*entrance);
        vec3 body=d*irradiance*washed*contact;
        l=mix(c*vec3(.083,.134,.197)+sky*.62+body*.75,c*.29+sky*.36+body*.39,road);
        l*=.68+.33*granule+.26*ash;
        l*=1.-.45*exp2(-abs(p.z+2.86)*34.);
        l+=warm*entrance*(1.-road)*.095*contact;
        float joint=crPhase(p.xz+vec2(0.,4.46),vec2(1.,.8));
        float edge=crLine(joint,.006,length(fwidth(p.xz)));
        float slab=.87+.25*rnd(floor((p.xz+vec2(0.,4.46))*vec2(1.,1.25)));
        l*=mix((1.-.68*edge)*slab,1.,road);
        l+=vec3(.026,.045,.081)*(1.-road)*crLine(joint-.012,.005,length(fwidth(p.xz)));

        // Wet asphalt itself is owned by RoadWorld after this local light
        // pass. Keep the slab/step specular response away from the vehicle lane.
        ws=1.;
      }
    #endif
    #if CR_SLOT == 4
      if(p.z>-2.88&&p.z<-2.72&&p.y<.19){
        float up=smoothstep(.155,.18,p.y);
        float line=crLine(crRepeat(p.x,1.),.006,fwidth(p.x));
        vec2 rock=vec2(p.x,p.y-p.z);
        float chalk=grain(rock*vec2(133.,108.));
        float silicate=grain(rock*vec2(31.,64.));
        float wetRock=wet*smoothstep(.27,.67,grain(rock*vec2(13.2,2.4)));
        float shoulder=exp2(-abs(p.y-.176)*139.);
        float groove=crLine(crRepeat(p.x-.013,1.),.005,fwidth(p.x));
        float full=1.-.5*line;
        l=c*vec3(.093,.179,.31)+cold*.052+warm*up*crPool(vec2(door*.71,0.))*.10;
        l*=full*(.71+.32*chalk+.29*silicate-.21*wetRock)*(.23+.77*smoothstep(.0,.093,p.y));
        l+=vec3(.045,.073,.102)*(shoulder*(.64+.25*silicate)+groove*.33);
        l+=warm*shoulder*crPool(vec2(door*.84,0.))*.054;
        ws=.99;
      }
    #endif
  #endif
  outgoingLight=mix(outgoingLight,crKnee(l,.86),weight*ws);
}

// Steep fabric: sheen and directional runoff, no invented flat pond. Actual dry panels remain untouched.
#if CR_SLOT == 4
if(crCanopyDamp>.006&&site.x>=29.17&&site.x<=36.83&&site.z>=-4.64&&site.z<=-3.72&&site.y>=2.178&&site.y<=2.862){
  vec3 p=site;
  float roofY=2.847-.569*(p.z+4.61);
  float same=1.-smoothstep(.018,.041,abs(p.y-roofY));
  float valance=1.-smoothstep(.008,.026,abs(p.z+3.75));
  float region=max(same,valance);
  float g=smoothstep(.28,.94,grain(p.xz*vec2(62.,22.)));
  float slope=clamp((p.z+4.61)/.86,0.,1.);
  float troughs=grain(p.xz*vec2(17.,1.39))+ .34*grain(p.xz*vec2(52.,3.87));
  float channels=pow(smoothstep(.45,1.07,troughs),4.);
  float flows=channels*crCanopyRun*(.58+.42*sin((p.z*9.7-clock*6.1+grain(p.xz*vec2(11.,.49))*2.8)*3.14));
  float trim=exp2(-abs(p.y-2.192)*60.);
  float glint=pow(max(0.,dot(N,normalize(V+vec3(.02,.6,.79)))),13.);
  float wetWeave=crCanopyDamp*(.42+.26*slope+.31*channels);
  vec3 wetCloth=outgoingLight*(vec3(.76,.84,.91)-.23*wetWeave)+
    vec3(.15,.22,.31)*(wetWeave*(.07+.13*g+.59*same*glint)+.29*trim*valance*crCanopyRun+
    max(0.,flows)*(.69*same+.37*valance));
  outgoingLight=mix(outgoingLight,wetCloth,clamp(region*crCanopyDamp,0.,1.));
}
#endif

// The drip line is a narrow wet margin at -3.73, not a slab-wide finish.
#if CR_SLOT == 0
if(crCanopyDamp>.014&&site.y>.11&&site.y<.148&&N.y>.78&&site.z>-4.39&&site.z<-3.19){
  float rimX=smoothstep(29.19,29.34,site.x)*(1.-smoothstep(36.69,36.81,site.x));
  float fallZ=site.z+3.700+.055*(grain(site.xz*vec2(7.3,1.4))-.5);
  float wetEdge=exp2(-abs(fallZ)*11.4)*(.43+.33*grain(site.xz*vec2(15.,9.4)));
  float drops=crCanopyRun*exp2(-abs(fallZ)*24.)*
    smoothstep(.59,.84,grain(site.xz*vec2(13.56,51.7)));
  outgoingLight*=1.-rimX*crCanopyDamp*wetEdge*.28;
  outgoingLight+=rimX*vec3(.091,.063,.039)*drops*.39;
}
#endif



`;
