// Read-only inspection of real LifeStage poses and lenses. No game state or model connection.
import {createStage} from '../../src/life3d/stage.ts';
import {compose} from '../../src/life3d/atelier-camera.ts';
const by=id=>document.getElementById(id);
const select=by('scene'),hour=by('hour'),footer=document.querySelector('footer');
const canvas=document.querySelector('canvas'),status=document.querySelector('output');
const rows=SHOTS;
const groups={
 '澪的房间':{sunset:'窗边写字',wide:'房间全景',home:'傍晚回家',window:'眺望海湾',dry:'阳台晾衣',sofa:'沙发休息',bed:'整理床铺',prep:'切菜',kitchen:'煮晚饭',wash:'洗碗',night:'深夜写字',sleep:'入睡'},
 '青庭湾':{pan:'海湾远眺',panRight:'海湾落日',panNight:'港口夜景',left:'阳台左端',right:'阳台右端'},
 '沿街':{soda:'住宅小路',streetwalk:'上学路上',studio2:'青庭写真馆',cafe:'街角咖啡店',evening:'雨中商店街'},
 '校园':{gate:'南门',class:'窗边座位',classwide:'教室',library:'图书室',stack:'书架',lunch:'午餐',hall:'食堂窗口',run:'操场',roof:'屋顶长椅',lookout:'天台远眺'}
};
for(const [name,labels] of Object.entries(groups)){
 const opt=document.createElement('optgroup');opt.label=name;select.append(opt);
 for(const [id,title] of Object.entries(labels))opt.append(new Option(title,id));
}
const chunks=new Map();
function chunk(name){
 if(!chunks.has(name))chunks.set(name,new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='./画面/'+name+'.js';script.onload=resolve;
   script.onerror=()=>reject(Error('请保留同目录下的「画面」文件夹：'+name));
   document.head.append(script);
 }));
 return chunks.get(name);
}
function fail(err){status.textContent=err.message;status.hidden=false;console.error(err);}
async function main(){
 await chunk('common');
 const s=await createStage(canvas);
 let playing=true,enhanced=true,rain=false,version=0,waiting=false,then=0,row,elapsed=0,dirty=true;
 const frame=()=>s.update({
   town:{id:'lead',location:row.place,action:null,concurrent:[],present:[],expression:'Calm',journey:null},
   shot:{place:row.place,anchor:row.anchor,sequence:[row.clip],reverse:false,leg:-1,private:false,layered:false},
   time:Math.round(+hour.value*36e5),rate:1,paused:!playing,weather:rain?'rain':'dry'
 });
 function reset(){s.lens.orbit=0;s.lens.zoom=1;}
 async function change(replace){
   const id=++version;waiting=true;status.hidden=false;
   status.textContent='正在打开'+select.options[select.selectedIndex].text+'…';
   if(replace){
     const [key,place,anchor,start,clip,t,custom,wet]=rows.find(r=>r[0]===select.value);
     const a=s.locations[place].anchors,point=a[anchor];let n=compose(place,anchor,point);
     if(custom&&custom!=='-'){
       const v=custom.split(',').map(Number);
       n={...point,camera:v.slice(0,3),target:v.slice(3,6),fov:v[6],position:v.slice(7,10),yaw:v[10]};
     }
     // Match camera even in before/after mode; do not alter normal game anchors.
     const shot=custom&&custom!=='-'?'view-'+key:anchor;
     a[shot]=n;
     row={place,anchor:shot,clip,t:+t};rain=wet==='wet';
     by('rain').setAttribute('aria-pressed',rain);
     hour.replaceChildren();
     for(const [str,value] of [['原时刻',start],['清晨',6.9],['上午',9.3],['正午',12],['午后',15.4],['落日',17.18],['暮色',18.42],['夜晚',21]]){
       const min=Math.round(+value*60);
       hour.add(new Option(str+'  '+String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0'),value));
     }
     reset();s.reset();
   }
   const file=s.locations[row.place].file;
   await chunk(file.split('/').pop().replace('.glb',''));
   if(id!==version)return;
   s.quality(true,enhanced);
   by('grade').textContent=enhanced?'看原版':'看新版';
   by('grade').setAttribute('aria-pressed',!enhanced);
   await frame();
   if(id!==version)return;
   if(replace)elapsed=row.t;
   s.seek(elapsed);dirty=true;
   waiting=false;then=0;
 }
 const pick=()=>change(true).catch(fail);
 const update=()=>{if(waiting)return;Promise.resolve(frame()).catch(fail);s.seek(elapsed);dirty=true;then=0;};
 function step(d){
   select.selectedIndex=(select.selectedIndex+d+select.length)%select.length;
   pick();
 }
 function hide(){footer.hidden=!footer.hidden;by('show').hidden=!footer.hidden;}
 by('grade').onclick=()=>{enhanced=!enhanced;change(false).catch(fail)};
 by('back').onclick=()=>step(-1);by('next').onclick=()=>step(1);
 select.onchange=pick;hour.onchange=update;
 by('rain').onclick=()=>{rain=!rain;by('rain').setAttribute('aria-pressed',rain);update()};
 by('play').onclick=()=>{playing=!playing;by('play').textContent=playing?'暂停':'播放';update()};
 by('hide').onclick=by('show').onclick=hide;
 canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
 canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){s.lens.orbit-=e.movementX*.006;dirty=true}};
 canvas.onwheel=e=>{s.lens.zoom=Math.min(1.69,Math.max(.51,s.lens.zoom+Math.sign(e.deltaY)*.08));dirty=true};
 canvas.ondblclick=()=>{reset();dirty=true};
 window.addEventListener("resize",()=>{dirty=true;});
 document.onkeydown=e=>{
   if(e.key.toLowerCase()==='h'){hide();return}
   if(e.target instanceof HTMLSelectElement&&!footer.hidden)return;
   if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1);
   if(e.code==='Space'){e.preventDefault();by('play').click()}
 };
 await change(true);
 footer.hidden=false;
 function draw(now){
   try{
     if((playing||dirty)&&!waiting&&s.ready&&s.due(now)){
       const dt=then?Math.min(.08,(now-then)/1000):0;
       then=now;
       if(!playing&&dirty)s.seek(elapsed);
       if(s.frame(dt)){if(playing)elapsed+=dt;dirty=false;status.hidden=true;}
     }
     requestAnimationFrame(draw);
   }catch(e){fail(e)}
 }
 requestAnimationFrame(draw);
 window.addEventListener('pagehide',e=>{if(!e.persisted)s.dispose()});
}
main().catch(fail);
