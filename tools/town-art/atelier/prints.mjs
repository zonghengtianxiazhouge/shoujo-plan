import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)),'media'));
const b=await chromium.launch();
try{
 const page=await b.newPage({offline:true});
 const all=await page.evaluate(()=>{
 const files={};let c,cv,w,h;
 const ink='#314655',milk='#fff7dd',rust='#b65439',blue='#216978',gold='#e3b276',jade='#275455';
 function rect(x,y,w,h,f){c.fillStyle=f;c.fillRect(x,y,w,h)}
 function start(width,height,bg){cv=document.createElement('canvas');w=cv.width=width;h=cv.height=height;c=cv.getContext('2d');rect(0,0,w,h,bg)}
 function text(value,x,y,size,col,font='Yu Mincho',weight=600,align='center'){
 c.font=weight+' '+size+'px "'+font+'", SimSun, serif';c.textAlign=align;c.textBaseline='middle';c.fillStyle=col;c.fillText(value,x,y)}
 function disk(x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
 function frame(v,col,l=2){c.strokeStyle=col;c.lineWidth=l;c.strokeRect(v,v,w-2*v,h-2*v)}
 function save(n){files[n]=cv.toDataURL().split(',')[1]}
 function wave(x,y,len,a,col,pos=0){
 c.beginPath();c.lineWidth=1.6;c.strokeStyle=col;for(let i=0;i<len;i++)c.lineTo(x+i,y+a*(Math.sin(i*.092+pos)+.66*Math.sin(i*.19+2*pos)+.4*Math.cos(i*.023+pos)));c.stroke()}
 start(1536,1024,milk);
 const titles=['星を編む','海辺の記憶','花とことば','春の標本','数学 II','化学基礎','国語総合','青い電車','風の色','月の手紙','英文法','東京散歩','写真と光','波打ち際','美術手帖','スケッチ'];
 const colors=[jade,'#424860',rust,'#cbac77','#ece4cb','#62948b','#375266','#b37453','#819a99','#883f38','#2c5366','#998168','#306365','#657789','#a74c3a','#4b5160'];
 titles.forEach((s,i)=>{
 let x=i*96,bg=colors[i],t=i===4?ink:milk;rect(x,0,96,1024,bg);
 for(let h of [24,35,822,935,972])rect(x+5,h,86,3,gold);
 [...s].forEach((ch,j)=>text(ch,x+48,144+75*j,54,t));
 disk(x+48,730,23,gold);disk(x+55,724,19,bg);text('青 庭',x+48,879,24,t);
 text('0'+(i%7+1),x+48,63,20,t,'Georgia',400);
 });
 save('spines');
 start(960,1220,'#fcf4dd');frame(33,'#ba9879',3);
 text('海 辺 の 町',480,134,70,jade);
 text('S E A S I D E   ·   S T U D I E S',480,219,27,rust,'Georgia');
 for(let j=0;j<21;j++)rect(89,310+39*j,774,1,'#d2c6b3');
 for(let j=0;j<8;j++)wave(110,806+j*39,508+j%3*79,6,'#4c6473',j);
 disk(767,372,62,'#de8358');
 for(let y=0;y<8;y++){c.beginPath();c.lineWidth=2;c.strokeStyle=ink;for(let i=0;i<752;i++)c.lineTo(107+i,511+y*34+Math.sin(i*.01+y*.84)*24+Math.cos(i*.03+y)*5);c.stroke()}
 for(let i=0;i<15;i++){let x=142+i*33,ht=54+24*Math.sin(i*1.3);c.strokeStyle=jade;c.strokeRect(x,565-ht,31,ht);rect(x+9,571-ht,8,13,ink)}
 text('17',480,1154,26,jade);save('folio');
 start(1420,860,'#183743');rect(0,0,w,48,'#254e55');for(let i=0;i<3;i++)disk(28+i*26,25,7,['#ffab86',gold,'#7eaf98'][i]);
 text('放課後のノート',702,25,20,'#fcf0da');
 text('MIO   /   LETTERS',154,130,21,milk,'Georgia');
 for(let [j,t] of ['夏の記録','スケッチ','やること','写真アルバム'].entries()){
 if(!j)rect(24,193,263,58,'#497374');text(t,75,224+j*76,24,milk,'Yu Gothic',400,'left');rect(43,217+j*76,10,14,gold)}
 rect(320,48,1100,812,'#dfddcb');rect(484,103,758,760,'#fcf7eb');
 text('海の見える坂道',865,243,49,ink);text('―  夏 の ノ ー ト  ―',866,317,21,rust);
 for(let [j,t] of ['放課後、いつもの坂道を少しだけ遠回りした。','昨日よりずっと青い海。窓を開けると、風が','何枚もノートをめくっていく。','','夕焼けの色を忘れないように、今日はここに','書き留めておこうと思う。'].entries())text(t,573,438+49*j,25,ink,'Yu Mincho',400,'left');
 rect(897,670,2,27,rust);save('letters');
 for(const [name,top,sub,base] of [
 ['cafe','珈琲 と 焼菓子','K I S S A    /    C O F F E E    &    C A K E',jade],
 ['paper','青空文庫','B O O K S    &    S T A T I O N E R Y','#813d35'],
 ['flower','花 だ よ り','S E A S O N A L   F L O W E R S','#455747'],
 ['lunch','本日の定食','焼き魚　・　ごはん　・　味噌汁',jade],
 ['club','写真部　作品展','放課後　・　第二校舎　２階',blue],
 ['run','風を追い越せ','陸上競技部　／　放課後練習',rust],
 ['shelf','文 学　・　小 説','L I T E R A T U R E     /     9 1 3',jade],
 ['drink','海 風 サ イ ダ ー','U M I K A Z E    /    S O D A',blue],
 ['summer','夏 季 講 習','月曜 〜 金曜　　図書室',jade],
 ['quiet','静 か に','図 書 委 員 会',jade],
 ['cooks','海 辺 食 堂','L U N C H    &    T E A','#88472d']
 ]){
 start(1120,328,base);frame(13,gold,3);frame(21,gold,1);
 text(top,w/2,128,99,milk);text(sub,w/2,246,34,gold);save(name)}
 start(540,800,jade);frame(13,milk,2);text('喫 茶',270,127,84,milk);text('M E N U',270,212,33,gold,'Georgia');rect(68,269,404,2,gold);
 for(let [i,t] of ['ブレンド珈琲','ミルクティー','自家製プリン','桃のタルト'].entries())text(t,270,348+i*87,43,milk);
 text('OPEN   8 : 00  –  18 : 00',270,729,25,gold,'Georgia');save('menu');
 return files
 });
 for(const [name,str] of Object.entries(all))fs.writeFileSync(name+'.png',Buffer.from(str,'base64'));
}finally{await b.close()}
