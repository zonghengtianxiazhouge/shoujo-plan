function paintTown(P,rect,k){
const [L,T,W,H]=rect,R=L+W,D=T+H,c=document.createElement('canvas');c.width=Math.round(k*W);c.height=Math.round(k*H);
 const g=c.getContext('2d',{alpha:false});g.setTransform(k,0,0,k,-L*k,-T*k);
 g.lineJoin=g.lineCap='round';
 const {roads,lots,river,north,south,railway,buildings,bridges}=P,rad=Math.PI/180,pi=Math.PI,r=rng(315613);
 const clamp=(n,l=0,h=1)=>Math.max(l,Math.min(h,n)),lerp=(a,b,f)=>a+(b-a)*f,pick=arr=>arr[Math.floor(r()*arr.length)],n2=(x,y)=>Math.exp(-x*x-y*y);
 const visible=([x,y],d=20)=>x>L-d&&x<R+d&&y>T-d&&y<D+d;
 function path(pts,closed=false,ctx=g){
  ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);if(closed)ctx.closePath();
 }
 function stroke(ink,w){g.strokeStyle=ink;g.lineWidth=w;g.stroke()}
 function fill(ink){g.fillStyle=ink;g.fill()}
 function poly(pts,ink,edge,w=.5){path(pts,true);fill(ink);if(edge)stroke(edge,w)}
 function line(pts,ink,w,dash){path(pts);if(dash)g.setLineDash(dash);stroke(ink,w);if(dash)g.setLineDash([])}
 function ellipse(x,y,a,b,ink,ang=0,edge,w=.5){g.beginPath();g.ellipse(x,y,a,b,ang,0,2*pi);fill(ink);if(edge)stroke(edge,w)}
 function box(x,y,w,h,ink,edge,d=.55){
  g.fillStyle=ink;g.fillRect(x,y,w,h);
  if(edge){g.strokeStyle=edge;g.lineWidth=d;g.strokeRect(x,y,w,h)}
 }
 function rectAt(p,w,h,a,ink,edge,d){poly(roundBox(p,w,h,a),ink,edge,d)}
 function local(p,t,fn){g.save();g.translate(...p);g.rotate(t);fn();g.restore()}
 function blob(x,y,rx,ry,ang=0,m=11,amount=.23){
   const vertices=[];
   for(let i=0;i<m;i++){
    const a=i*2*pi/m,s=1+(r()-.5)*amount;
    vertices.push([x+rx*Math.cos(a)*s*Math.cos(ang)-ry*Math.sin(a)*s*Math.sin(ang),y+ry*Math.sin(a)*s*Math.cos(ang)+rx*Math.cos(a)*s*Math.sin(ang)]);
   }
   return vertices;
 }
 const {noise,altitude,populate}=valleyLand(river);
 function relief(){
   // 先在米制高程场上做分层设色和斜照，再叠加田埂、林缘和河漫滩。
   const ratio=Math.min(1.4,k),cv=document.createElement('canvas'),w=cv.width=Math.ceil(W*ratio),h=cv.height=Math.ceil(H*ratio),ct=cv.getContext('2d'),pixels=ct.createImageData(w,h),data=pixels.data;
   const meter=1/ratio,arr=new Float32Array((w+2)*(h+2)),colors=[[222,210,166],[214,208,157],[205,200,149],[177,183,138],[132,157,130],[104,137,126],[85,116,119],[77,96,114],[88,100,128],[115,121,143]];
   for(let j=-1;j<=h;j++)for(let i=-1;i<=w;i++)arr[(j+1)*(w+2)+i+1]=altitude(L+i*meter,T+j*meter);
   const nr=rng(53337);
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const index=4*(j*w+i),p=(j+1)*(w+2)+i+1,x=L+i*meter,y=T+j*meter;
     const a=arr[p],shade=clamp(((arr[p+1]-arr[p-1])*.71+(arr[p+w+2]-arr[p-w-2]))*ratio*1.42,-.084,.1);
     const n=noise(x/9,y/10),f=clamp(a*4.9+.44*noise(x/38,y/31)+.24*n+.09*noise(x/3,y/4),0,colors.length-1.001),i0=Math.floor(f),c0=colors[i0],c1=colors[i0+1];
     const contour=(a>.294&&a*10%1<.063)?-12:0;
     const val=shade*221+contour+n*4+(nr()-.5)*9+noise(x/24,y/27)*5+noise(x/2.4,y/2.7)*3;
     for(let b=0;b<3;b++)data[index+b]=lerp(c0[b],c1[b],f-i0)+val;
     data[index+3]=255;
   }
   ct.putImageData(pixels,0,0);g.drawImage(cv,L,T,W,H);cv.width=cv.height=0;
 }
 relief();
 const channel=north.concat([...south].reverse()),greenbelt=beside(north,-16).concat(beside(south,16).reverse());
 poly(greenbelt,'#adbd8e98');
 // 耕地沿地形形成细窄曲边，渠沟随田埂拐弯。
 const fields=[];
 for(const {base,ridges,shade} of P.farms){
   for(let a=0;a+1<ridges.length;a++){
    const top=ridges[a],bottom=ridges[a+1];
    let at=0;
    while(at<base.length-1){
      const end=Math.min(base.length-1,at+Math.round(6+r()*11)),patch=top.slice(at,end+1).concat(bottom.slice(at,end+1).reverse());
      fields.push(patch);
      const tone=shade==='rice'?pick(['#b0c3a1','#bcbf92','#cccd97','#ddd198','#d5c48c','#b8bd84','#d3ce99','#adc098']):pick(['#c0bd88','#ddbe83','#d7c487','#afaf77','#c2c58b','#c9b681']);
      poly(patch,tone,'#998b5aa3',1.45);
      poly(patch,'#ffffff00','#fff1be',.56);
      for(let j=1;j<5;j++){
        const line1=[];for(let l=at;l<=end;l++)line1.push([lerp(top[l][0],bottom[l][0],j/5),lerp(top[l][1],bottom[l][1],j/5)]);
        line(line1,'#77875b59',.31);
      }
      at=end;
    }
   }
   line(base,'#a09e76',2.2);line(base,'#bcd8c5',1.2);
 }
 for(const {type,poly:pts} of lots){
  if(type==='campus'){poly(pts,'#ead6b7','#91836d',2.5);poly(pts,'#0000','#fff6d5',1.4)}
  if(type==='yard'||type==='square')poly(pts,type==='yard'?'#d7b890':'#efdbb9','#b4a588',.7);
  if(type==='park'||type==='grove')poly(pts,type==='park'?'#b5c584':'#91a67f','#e8ddab',1.4);
 }
 // 校舍内庭和旧民居的围合庭院。平整操场与校外坡地形成对照。
 const sc=(u,v)=>add([914,235],-.125,u,v);
 for(const [x,y,w,d] of [[-90,-1,34,6],[-76,55,24,31],[-44,59,31,30],[-9,55,26,31],[98,76,17,27],[-31,-15,63,17],[17,-62,3,78]]){
   rectAt(sc(x,y),w,d,-.125,'#bcc184','#ffffdc',.81);
 }
 for(const [x,y,radius] of [[-11,53,6],[-81,59,7]]){
   const p=sc(x,y);ellipse(...p,radius,radius,'#e9d6ac',0,'#faefc7',.9);
 }
 for(const b of buildings){
  if(b.type==='house'||b.type==='shop'||b.type==='apartment'||b.type==='store'||b.type==='studio')rectAt(b.p,b.w+4+r()*4.7,b.d+6.9,b.t,pick(['#e5cfa9','#ead5ae','#ddc299','#ead6b6','#e6cfad']),'#92866991',.57);
 }
// 沿水面、路肩和建筑退界保留空间，林缘随坡度与溪岸起伏。
 const mask=document.createElement('canvas'),mw=mask.width=W,mh=mask.height=H,mg=mask.getContext('2d',{willReadFrequently:true});
 mg.translate(-L,-T);mg.lineCap=mg.lineJoin='round';
 function noTree(pts,border,center=true){path(pts,center,mg);mg.lineWidth=border;mg.stroke();if(center)mg.fill()}
 for(const s of roads)noTree(s.path,s.w+4.3,false);
 noTree(railway,13.2,false);noTree(P.millRace,6,false);noTree(channel,10);
 for(const b of buildings)noTree(roundBox(b.p,b.w+1,b.d+1,b.t),3);
 for(const pts of fields)noTree(pts,2.5);
 for(const {type,poly:pts} of lots)if(!['park','grove'].includes(type))noTree(pts,3);
 for(const b of bridges)noTree([b.start,b.end],b.w+4.8,false);
 const clear=mg.getImageData(0,0,mw,mh).data;
 const open=([x,y])=>!clear[4*(Math.round(x-L)+mw*Math.round(y-T))+3];
 const trees=[],tones=[
  ['#475f5a','#688971','#91a274','#b4bd84'],['#506e64','#7d976f','#afba75','#d1cd86'],['#7e7f5e','#a49f61','#d4b459','#f0ce72'],
  ['#96674e','#ba7953','#da8d59','#fac074'],['#8a6156','#bf7357','#de8461','#f9ae7b'],['#886964','#c88e77','#e8b09a','#ffdec1'],
  ['#475e66','#587b78','#71917c','#91aa88'],['#728357','#9ca665','#bfc373','#d6d180'],['#755960','#a25b51','#be6452','#ed9475']
 ];
 function tree(p,sz,variant=-1,pine=false){
   if(!visible(p,sz*2))return;
   const [x,y]=p,shade=noise(x/46+9,y/52-8)+noise(x/11,y/16)*.43+(r()-.5)*.67+.14;
   if(variant<0)variant=pine?6:shade<-.46?6:shade<.07?0:shade<.45?1:shade<.72?7:shade<.97?2:shade<1.16?3:shade<1.32?4:8;
   trees.push([x,y,sz,variant,pine]);
 }
 populate(visible,open,tree);
 // 校园树列、堤上成排的樱与榉，巷里一两株私家庭树。
 for(const b of buildings.filter(b=>b.side)){
  for(let j=0;j<2;j++){
   const p=add(b.p,b.t,(j?1:-1)*(b.w*.5+2+r()*1.5),b.side*(r()*10-2));
   if(open(p))tree(p,1.7+r()*2.4,r()<.09?5:-1);
  }
 }
 for(const [pts,offset] of [[north,-11.6],[south,12.2],[north,-3.9]]){
  const bank=beside(pts,offset);
  for(let j=0;j<bank.length;j+=3+Math.round(r()*3)){
   const p=bank[j];
   if(p[0]<-80||p[0]>1260||!open(p)||r()<.18)continue;
   tree(p,3.1+r()*2.8,r()<.35?pick([2,3,5]):pick([0,1,6,7]));
  }
 }
 for(const {type,poly:pts} of lots.filter(a=>a.type==='grove'||a.type==='campus'||a.type==='park')){
   for(let j=0;j<pts.length;j++){
    const a=pts[j],b=pts[(j+1)%pts.length],len=dist(a,b),t=angle(a,b);
    for(let u=3;u<len;u+=6+r()*4){
     const p=add(a,t,u,type==='campus'?-3:3);
     if(open(p))tree(p,3.2+r()*2.6,type==='grove'?6:pick([0,1,2,4,5,7]),type==='grove');
    }
   }
 }
 // 门前列植的樱树，庭院里的老榉树，路旁铺地间歇地放开。
 for(let i=-110;i<106;i+=8.7){
   if(Math.abs(i+44)>6)tree(sc(i,94+r()*3),4.1+r()*1.1,pick([0,5,5,5,3,2]));
 }
 for(let i=-78;i<88;i+=9.3){
   tree(sc(-130,i),3.5+r()*.88,pick([1,2,6]));
   if(i>36)tree(sc(128,i),3.4+r(),pick([1,4,5]));
 }
 for(let i=44;i<=77;i+=7)for(const side of [-1,1])tree(sc(-44+side*6,i),3.2,1);
 for(let i=-52;i<7;i+=7.5)tree(sc(i,-14),4.6,pick([0,1,2,4,5]));
 for(const [x,y,s,t] of [[-77,56,7,2],[-81,59,4,3],[-10,56,7.8,5],[-93,45,4,1],[113,69,5,0]])tree(sc(x,y),s,t);
 for(let j=0;j<26;j++){
  const x=638+113*r(),y=618+112*r();
  if(inside([x,y],lots.find(l=>l.type==='park').poly)&&open([x,y]))tree([x,y],3+3*r(),pick([1,2,3,5,7]));
 }
 // 站前小广场：一排自行车、两处花池与候车长椅。
 for(const [x,y] of [[521,409],[531,406],[566,399],[574,397]]){
  rectAt([x,y],6.2,4.4,-.18,'#b1ad7d','#f4e5b8',.56);
  tree([x,y],3.1,1);
  rectAt([x+.6,y+3.3],3.9,1.1,-.18,'#985d43','#f6e5c3',.27);
 }
 for(let i=0;i<8;i++){
   rectAt([538+i*1.26,408-i*.27],.57,2.5,-.09,i%3===0?'#a47469':'#67717e','#f2ded0',.2);
 }
 function drawTrees(){
  trees.sort((a,b)=>a[1]-b[1]);
  for(const [x,y,s,,needle] of trees){
   ellipse(x+s*.45,y+s*.49,s*.99,s*.72,'#3e42464a',.55);
  }
  for(const [x,y,s,t,needle] of trees){
   const [low,mid,high,light]=tones[t];
   if(needle){
    const verts=[[0,-1.65],[.32,-.82],[.19,-.86],[.58,-.2],[.37,-.23],[.81,.51],[.05,.77],[-.76,.48],[-.39,-.13],[-.55,-.1],[-.22,-.76],[-.31,-.68]].map(([a,b])=>[x+a*s,y+b*s]);
    poly(verts,low);
    poly([[x,y-1.65*s],...verts.slice(7),[x+.12*s,y+.6*s]],mid);
    line([verts[9],verts[10],verts[11],verts[0]],high,s*.081);
    line([verts[7],verts[8]],high,.31);
   }else{
    // 以手刻的小片合成树冠，不做重复的圆点贴章。
    const top=y-.16*s;
    poly(blob(x,top,s*.98,s*.93,.2,12,.37),low);
    poly(blob(x-.1*s,top-.22*s,s*.9,s*.82,.35,10,.37),mid);
    poly(blob(x-.21*s,top-.42*s,s*.66,s*.57,-.46,9,.5),high);
    for(let j=0;j<5;j++){
      const a=(j*.48+2.61+r()*.23),m=s*(.19+r()*.26);
      ellipse(x+Math.cos(a)*s*.7,top+Math.sin(a)*s*.69,m,m*.82,j>1?high:mid);
    }
    for(let j=0;j<4;j++){
     const u=(r()-.46)*1.16,v=-.89+r()*.49;
     ellipse(x+u*s,top+v*s,(.07+.14*r())*s,.1*s,light,-.49);
    }
   }
  }
 }
 drawTrees();mask.width=mask.height=0;
 // 青庭川：浅滩、滩头碎石和等水深线。水面保留纸色。
 function pond(pts){
   const bank=curve(pts.concat([pts[0]]),.91,2);
   poly(bank,'#78abc1','#89936e',3.2);poly(bank,'#79adbc','#d5d5a2',1.8);
   g.save();path(bank,true);g.clip();
   for(let i=0;i<95;i++){const [x,y]=pick(bank);ellipse(x+(r()-.5)*14,y+(r()-.5)*14,1+r()*4,.3,'#d4f6e8aa')}
   g.restore();
 }
 line(P.millRace,'#8c8e72',5.3);line(P.millRace,'#c2d6b4',4.2);line(P.millRace,'#71b4bc',2.8);line(P.millRace,'#d8f2dc',.52,[4.1,6]);
 for(const {type,poly:pts} of lots)if(type==='lake'||type==='millpond')pond(pts);
 poly(channel,'#7ec0c7','#928d73',2.1);poly(channel,'#77b7c3','#e3d3ac',1.2);
 g.save();path(channel,true);g.clip();
 for(const [d,tone] of [[1.5,'#a1cfc9'],[3.5,'#85c2c8'],[6,'#70b4c4'],[10,'#64a6bf'],[14,'#599fbb']]){
   const lo=beside(north,([x])=>d*(1+noise(x/35,20)*.41)+1.3*Math.sin(x/64));
   const hi=beside(south,([x])=>-d*(1+noise(x/60,11)*.39)+1.45*Math.sin(x/70));
   poly(lo.concat(hi.reverse()),tone);
 }
 for(let i=0;i<river.length;i+=2){
  const a=river[i],b=river[Math.min(i+1,river.length-1)],theta=angle(a,b);
  for(let j=0;j<8;j++){
   const v=32*(r()-.5)*2,[x,y]=add(a,theta,r()*3,v);
   ellipse(x,y,r()*9+.5,.07+.33*r(),pick(['#fbffea61','#b7f5df48','#467fa43c','#eef6db67']),theta*.3);
  }
 }
 for(const [B,side] of [[north,1],[south,-1]]){
  for(let i=3;i<B.length-3;i++){
   const [x,y]=B[i],t=angle(B[i-2],B[i+2]),m=noise(x/51,y/58)*.7+noise(x/18,y/28)*.38;
   if(m>.18){
    const u=12*m;
    ellipse(x,y,6+r()*4.3,u,'#ddcfab',t);
    ellipse(x,y,6.4,u*.78,'#f2e3bd',t);
    for(let j=0;j<4;j++){const [a,b]=add([x,y],t,r()*4,side*(r()*u+1));ellipse(a,b,.46+r()*.67,.3+r()*.54,pick(['#a1a79d','#e2d4b5','#aea595','#92999a']),t)}
   }
  }
 }
 g.restore();
// 桥墩与堤岸交代高差。除了这些明确的跨越处，水面上不铺街道。
 const ordered=[...roads].sort((a,b)=>a.w-b.w);
 for(const {start,end,w,type} of bridges)line([add(start,0,2.4,3.2),add(end,0,2.4,3.2)],'#2739546e',w+4.2);
 for(const {path:pts,w,type} of ordered)if(type!=='foot'){
    line(pts,'#ae966f69',w+3.4);line(pts,'#a3896dcd',w+1.28);
 }
 for(const {path:pts,w,type} of ordered)if(type==='foot'){
  line(pts,'#a8926f80',w+.78);line(pts,'#fae9c3',w);
 }
 for(const {path:pts,w,type} of ordered)if(type!=='foot')line(pts,type==='main'?'#fff6da':'#fbebca',w);
 for(const {path:pts,w,type} of ordered)if(type==='main'){
   line(pts,'#e3bc8585',w-2.8);
   line(pts,'#fffde8bf',.42,[3.5,3.1]);
 }
 for(const {start,end,w,type} of bridges){
  const t=angle(start,end),d=dist(start,end);
  local(start,t,()=>{
    const wood=type==='wood',steel=type==='rail',rail=type==='vermillion'?'#b35335':wood?'#856349':steel?'#586476':'#89847b';
    box(0,-w/2-1,d,w+2,'#80655d');
    box(0,-w/2,d,w,wood?'#d6a575':steel?'#94a1ad':'#faf0cd');
    if(wood||steel)for(let x=1;x<d;x+=wood?1.25:6)box(x,-w/2,.41,w,wood?'#9e7554':'#67717b');
    else box(0,-w/2+1.2,d,w-2.4,type==='vermillion'?'#e39b74':'#dcc3a6');
    for(const y of [-w/2,w/2]){
     box(0,y-.56,d,1.12,rail);
     for(let x=1;x<d;x+=5.5)box(x-.6,y-1.1,1.6,2.2,rail,'#ffe7bf',.23);
    }
  });
 }
 // 双轨、横木、道口，列车与站台同向。
 line(railway,'#b59a7d',8.6);line(railway,'#766c6b',7.1);
 for(let d of [-1.75,1.75]){
   const track=beside(railway,d);
   line(track,'#63595b',2.93);
   line(track,'#443f4a',2.55,[.38,.88]);
   line(track,'#e3d6ba',1.68);
   line(track,'#6a666a',1.02);
 }
 for(const [x,height] of [[335,6],[370,3],[455,6],[499,8],[654,6],[799,7],[1012,8],[1117,9]]){
   const y=polyAt(railway,x),a=Math.atan2(polyAt(railway,x+4)-polyAt(railway,x-4),8);
   local([x,y],a,()=>{
     box(-height/2,-4.4,height,8.8,'#e5cdb4');
     for(const z of [-1.75,1.75])for(const side of [-1,1])box(-height/2,z+side*.68,height,.28,'#7b7365');
     for(const side of [-1,1]){
      box((height/2+.92)*side-1,side*5.8-.8,2,1.6,'#483f42','#f8c565',.4);
      for(let i=0;i<4;i++)box((i*.8-height/2-1)*side,side*5.8-.27,.6,.54,i%2===0?'#3e3936':'#f6cc6e');
     }
   });
 }
 for(let i=25;i<railway.length-21;i+=21){
  const p=railway[i],a=angle(railway[i-2],railway[i+2]);
  for(const d of [-4.1,4.1]){
    const u=add(p,a,0,d);line([u,add(u,0,2,3)],'#413c4d72',.97);ellipse(...u,.65,.65,'#5c5a65');
  }
 }
 // 车站西口、校门和商店街口斑马线。
 for(const [x,y,t,w] of [[501,410,-.19,6.8],[524,440,-.87,7.2],[535,456,-.16,7.2],[543,444,1.41,6.4],[668,419,-.31,5.4],[888,361,-.05,7.5],[618,320,-.73,5.4],[478,309,1.8,7.1],[607,434,1.45,6.3],[584,604,-.39,7.2]]){
   local([x,y],t,()=>{box(-w/2,-1.6,w,3.2,'#cabcad');for(let i=.4;i<w-.3;i+=.89)box(i-w/2,-1.45,.46,2.9,'#fffce3')});
 }
 function car(p,a,color,train=false){
  const w=train?18:4.2,d=train?3.1:2;
  local(p,a,()=>{
    box(-w/2+.4,-d/2+.7,w,d,'#4d454871');
    box(-w/2,-d/2,w,d,color,'#514a5073',.28);
    box(-w*.42,-d*.33,w*.82,d*.66,'#53606a');
    box(-w*.32,-d*.39,w*.62,d*.78,train?'#faf0d9':color);
    if(train){
     for(let i=-6;i<7;i+=4.9)box(i,-.7,2,1.4,'#c1b6a5','#f6ebd6',.24);
     box(-w/2,-d/2,w,.42,'#ffc282');
    }
  })
 }
 for(const name of ['北麓旧道','沿河旧街','南岸道','桥通','东麓道','通学坂']){
   const p=roads.find(s=>s.name===name).path;
   for(let i=10;i<p.length-8;i+=Math.floor(24+105*r())){
    const t=angle(p[i-3],p[i+3]),side=r()<.5?-1:1;
    const q=add(p[i],t,0,side*1.61);
    if(Math.abs(q[1]-polyAt(railway,q[0]))>9)car(q,t,pick(['#d6876a','#8697a3','#fffbea','#f1b562','#795e5c','#f1e7ce']));
   }
 }
 for(const x of [389,408,427]){
   const y=polyAt(railway,x),t=Math.atan2(polyAt(railway,x+6)-polyAt(railway,x-6),12);
   car(add([x,y],t,0,-1.65),t,'#cf5f39',true);
 }
// 瓦顶和檐口按每栋的长边来排。整体有轻微南向投影，门面朝路。
 const roofs=[
 ['#596171','#8490a0','#a9b5bc'],['#80594e','#ad7360','#de9474'],['#7f7065','#af9a7a','#cec1a8'],
 ['#485563','#697783','#9ba1a9'],['#74585a','#9a7272','#c19888'],['#756f6b','#aca49a','#d5cec2'],['#615f6c','#817f8b','#afadb2']
 ];
 function roof(w,d,tone,gable=false,tiles=true){
   const [lo,mid,hi]=tone,a=w/2,b=d/2,u=Math.min(a*.65,b*.76),e=gable?0:u;
   box(-a,-b,w,d,lo,'#574649cf',.59);
   poly([[-a,-b],[a,-b],[a-e,0],[-a+e,0]],hi);
   poly([[-a,-b],[-a,b],[-a+e,0]],mid);
   poly([[-a,b],[a,b],[a-e,0],[-a+e,0]],mid);
   poly([[a,-b],[a,b],[a-e,0]],lo);
   if(tiles&&k>1.1){for(let i=-a+.74;i<a-.4;i+=.84){
      box(i,-b+.16,.108,d-.29,'#302c4737');
   }}
   line([[-a+e,0],[a-e,0]],'#f7e5ccba',.49);
   if(!gable){
     line([[-a,-b],[-a+e,0],[-a,b]],'#e7dac495',.34);
     line([[a,-b],[a-e,0],[a,b]],'#77645fb5',.31);
   }
   line([[-a,b],[-a,-b],[a,-b]],'#fff9de80',.32);
 }
 function stadium(w,d){
   const sx=w/2,sy=d/2;
   box(-sx,-sy,w,d,'#e8c699','#cda37f',1.3);
   function lane(a,b,n,ink,edge,width){
     g.beginPath();g.roundRect(-a,-b,a*2,b*2,n);fill(ink);if(edge)stroke(edge,width);
   }
   lane(49,65,45,'#c98665','#b17158',1);
   for(let j=0;j<6;j++)lane(48-j*1.28,64-j*1.28,44-j*1.28,'#0000','#fae2bf',.29);
   lane(39.7,55.7,35.7,'#a5b87d','#ffedce',.81);
   box(-27,-41,54,82,'#a8be86','#f7f1c8',.54);
   for(let j=-40;j<41;j+=12)box(-26.5,j,53,6,'#72895d25');
   line([[-27,0],[27,0]],'#fcf3d5',.46);
   ellipse(0,0,7.6,7.6,'#0000',0,'#fcf3d5',.48);
   for(const s of [-1,1]){
    box(-16,41*s,32,-12*s,'#0000','#fff8d7',.42);
    box(-7,41*s,14,-5*s,'#0000','#fff8d7',.42);
    box(-4,41*s,8,2*s,'#d9d8b9','#fff8d7',.45);
   }
   for(let j=-47;j<-40;j+=1.25)line([[j,-6],[j+1.25,-6]],'#fff8d7',.64);
   box(-55,17,5,38,'#9d7a66');
   for(let j=0;j<4;j++)box(-55+j,17,.65,38,'#e9c59c');
 }
 function building(b){
   const {w,d,type,id,style}=b,a=w/2,z=d/2,shade=roofs[style%roofs.length],tall=['school','gym','station','theater','temple','apartment'].includes(type);
   if(!visible(b.p,Math.max(w,d)))return;
   if(type==='track'||type==='pool'||type==='court'){
    local(b.p,b.t,()=>{
      if(type==='track')return stadium(w,d);
      if(type==='pool'){
        box(-a,-z,w,d,'#e7ddc4','#a59f8c',1.1);
        box(-a+4.5,-z+4,36,d-8,'#76bed3','#f8f4e5',1.4);
        for(let i=0;i<7;i++)line([[-a+5,3.1*i-9.4],[-a+40,3.1*i-9.4]],'#f8ffffbb',.45);
        box(a-9,-z+1,8,d-2,'#86a5b3','#748590',.55);
      }else{
        box(-a,-z,w,d,'#96aa89','#7d846a',1.1);
        for(let i of [-12,12])for(let j of [-16,16]){
          box(i-7,j-12.5,14,25,'#739f99','#f5efd1',.53);
          box(i-5.6,j-6.5,11.2,13,'#0000','#f5efd1',.43);
          line([[i,j-6.5],[i,j+6.5]],'#f5efd1',.46);
          line([[i-8,j],[i+8,j]],'#514f4bb0',.95);
          line([[i-8,j-.5],[i+8,j-.5]],'#ffffe2',.66);
        }
      }
    });return;
   }
   if(type==='platform'){
    local(b.p,b.t,()=>{
     box(-a,-z,w,d,'#e2c99d','#89715c',.7);
     box(-a,-z+.48,w,.6,'#ffdb7a');box(-a+2,-z+1.3,w-4,.37,'#efeee0');
     box(-a+4,-z+1.8,w-8,d-2,'#7a8386');
     for(let j=-a+5;j<a-4;j+=4)box(j,-z+1.8,.4,d-2,'#b6c8c1');
    });return;
   }
   const height=tall?3.7:1.8;
   const rad=height*.76;
   rectAt(add(b.p,0,rad,rad),w+1,d+1,b.t,'#56475258');
   rectAt(add(b.p,0,rad*.71,rad*.65),w+.7,d+.7,b.t,'#5549513e');
   rectAt(b.p,w-.4,d-.4,b.t,'#987961','#765f54',.6);
   if(b.side&&(type==='house'||type==='shop')){
     local(b.p,b.t,()=>{
        const side=-b.side,sidewalk=side*(z+3.2);
        box(-a-1.4,sidewalk,w+3.2,.47,'#877e68');
        box(-1.6,sidewalk,3.2,.61,'#eedaba');
        if(style===1||style===4)box(a+1.25,-z-1.3,.54,d+4.1,'#847863');
        if(style===2||style===3)box(-a-1.75,-z-1.6,.65,d+4.5,'#917f6b');
        if(b.door&&style===1)box(-a-.41,-side*(z+1.6),3.1,side*3.3,'#987b57','#eee3bd',.27);
        if(b.door&&style===4)box(-a-1.3,-side*(z+1.6),3.1,side*3.1,'#866453','#eadab7',.39);
     });
   }
   local(b.p,b.t,()=>{
     const side=b.side?-b.side:1;
     if(type==='house'||type==='shop'||type==='apartment'||type==='studio'){
       if(b.door){
        box(-1,side*z,2.1,side*(b.id?1.65:2.3),'#f3dcb7');
        box(-a-1.3,-side*(z+1.4),w+2.6,.76,pick(['#8d9762','#9d956a','#888964','#a59c7b']));
       }
       box(-a+.43,side*(z-.88),w-1,.72,'#f1ddba');
       for(let j=-a+1.2;j<a-.6;j+=2.5)box(j,side*(z-.86),1.14,.68,'#61585a');
     }
   });
   local([b.p[0]-.64*height,b.p[1]-.79*height],b.t,()=>{
     switch(type){
      case 'school':case 'store':case 'theater':{
       const isSchool=type==='school',tone=type==='theater'?'#cb7760':isSchool?'#eee4d2':'#ded5be';
       box(-a,-z,w,d,tone,'#886e60',.88);
       box(-a+1.3,-z+1.3,w-2.6,d-2.6,'#a588793b','#fff2df',.65);
       for(let j=-a+3;j<a-3;j+=5)box(j,-z+2,.18,d-4,'#846b672e');
       for(let j=-a+2;j<a-4;j+=18){
        box(j,-z+3,4.2,2.8,'#998f85','#fff3d3',.39);
        box(j,-z+3,3.6,2.2,'#d1c8b7');
       }
       if(isSchool&&style===0){
         box(-52,-7,32,13,'#89a597','#e9f0d8',.97);
         box(-6.5,-z-1,13,d+1,'#f8ead3','#a58b72',.74);
         box(-4.5,-6,9,8,'#a1afb2','#706c6a',.72);
         for(let j=13;j<56;j+=16)box(j,-7,9,7,'#889aa3','#f9ebcf',1);
       }
       if(type==='theater'){
        box(-a+5,z-2,w-10,3.8,'#9c4345','#f4c778',.7);
        for(let j=-a+6;j<a-4;j+=2.4)ellipse(j,z, .43,.43,'#ffdf8b');
       }else if(!isSchool)box(-a,z-1,w,1.6,style===1?'#609c9a':style===2?'#d6895d':'#bc8554');
       break;
      }
      case 'gym':case 'glass':{
       box(-a,-z,w,d,'#69909d','#525f69',.83);box(-a,-z,w,d*.64,'#9ebbc2');
       for(let j=-a+1;j<a;j+=type==='glass'?2.5:4.6){
         box(j,-z,.47,d,'#d0dbd4');box(j+.44,-z,.47,d,'#455b7066');
       }
       box(-a,-.4,w,1.2,'#d6d9ca');
       if(type==='gym')for(let j=-23;j<23;j+=7.3)box(j,-16,3,8,'#678290','#dfe7df',.33);
       break;
      }
      case 'temple':case 'station':{
       roof(w+1,d+.8,roofs[3],false);
       if(type==='temple'){
         box(-a-1,-.48,w+2,.96,'#344554');
         box(-a-1,-.48,w+2,.25,'#dbbb85');
         for(let j of [-1,1])box(j*(a-1)-.87,z,1.7,1.71,'#b4523e');
       }else{
         box(-6,-z+1,12,d+2,'#876554');roof(11,d+2.5,roofs[1]);
         box(-a+1,z-.3,w-2,1,'#f6db9f');
       }
       break;
      }
      case 'gazebo':poly(blob(0,0,4.6,4.6,.21,8,0),'#c4664e','#874944',.8);ellipse(0,0,1,1,'#e4a266');break;
      default:{
       roof(w+.65,d+.76,type==='mill'?roofs[1]:shade,style%3===0);
       if(type==='shop'||type==='studio'||type==='stall'){
        const dir=b.side?-b.side:1;
        const h=dir===-1?-z-1.53:z+.22;
        const awning=pick(['#ab5442','#739886','#cf8650','#b46852','#7290a5','#634e64']);
        box(-a+.3,h,w-.6,1.7,awning,'#684c45',.27);
        for(let j=-a+.4;j<a-1;j+=1.5)box(j,h,.61,1.56,'#ffefcc');
        if(type==='studio'){ellipse(0,0,2,2,'#f0d7b6');ellipse(0,0,1.54,1.54,'#7e655c');ellipse(0,-.5,.62,.69,'#dceaf6')}
       }else if(style===3||style===5){
        box(-a*.61,.34,a*1.09,z*.72,'#5b6573','#d6cabc',.23);
        for(let j=-a*.58;j<a*.52;j+=1.3)box(j,.34,.12,z*.72,'#b6bcb6');
       }else if(style===1||style===6){
        box(a*.6,-z*.61,1.2,1.4,'#544947','#f6e4bf',.23);
       }
      }
     }
   });
 }
 for(const b of [...buildings].sort((a,b)=>a.p[1]-b.p[1]))building(b);
 // 水车、鸟居、庭藤、通学门柱。
 local(P.millHub,0,()=>{
  ellipse(0,0,5.1,5.1,'#795a4a');ellipse(0,0,3.9,3.9,'#b8b89f','#e4be87',.57);
  for(let i=0;i<10;i++)line([[0,0],add([0,0],i*pi/5,5)],'#89604b',.77);
  ellipse(0,0,.95,.95,'#412f2a');
 });
 for(const [x,y] of [[315,137],[310,166]]){
  local([x,y],.14,()=>{box(-7.5,1,15,2.3,'#60483e72');box(-6,-1.1,12,2.1,'#ce5432');box(-7,-1.8,14,1.3,'#574645');box(-5,2,10,.89,'#b85233');for(let i of [-4,4])box(i-.5,-1.2,1.15,5,'#ad4330')});
 }
 local([685,699],.62,()=>{box(-16,-2.2,32,4.4,'#825c50');for(let j=-16;j<15.5;j+=1.3){
  ellipse(j,r()*3-1.5,1.7+r(),1.6+r(),pick(['#b195b5','#9980ab','#855e89','#d8b6c2']),.8);
 }});
 for(const i of [-5,5])rectAt(add(P.places.school.p,-.125,i),2.6,3.5,-.125,'#a57758','#fff1d7',.54);
 // 统一纸张的细颗粒，不叠加图片和照片。
 // 老街前的拱廊和沿站前坡散布的灯柱。
 for(const x of [412,442,472,507,553,586,615,644]){
   const q=roads.find(s=>s.name==='沿河旧街'),z=polyAt(q.path,x);
   for(const sign of [-1,1]){
    line([[x,z+sign*3.66],[x+1.85,z+sign*3.66+2]],'#42303d66',.66);
    ellipse(x,z+sign*3.66,.74,.74,'#fff9c4',0,'#85544e',.36);
   }
 }
 if(W>2000){
   // 山林在远景里逐渐淡入薄雾，避免竖屏留出大片平光林冠。
   const haze=g.createRadialGradient(600,385,498,600,385,1295);
   haze.addColorStop(0,'#d9dae300');haze.addColorStop(.46,'#7c87a655');haze.addColorStop(1,'#536780af');
   box(L,T,W,H,haze);
 }
 const nr=rng(49213);
 g.setTransform(1,0,0,1,0,0);
 for(let y=0;y<c.height;y+=256){
   const d=g.getImageData(0,y,c.width,Math.min(256,c.height-y)),arr=d.data;
   for(let i=0;i<arr.length;i+=4){
     const grain=(nr()+nr()-1)*(k<2?8.3:11);
     arr[i]+=grain+1;arr[i+1]+=grain;arr[i+2]+=grain+1.8;
   }
   g.putImageData(d,0,y);
 }
 return c;
}
