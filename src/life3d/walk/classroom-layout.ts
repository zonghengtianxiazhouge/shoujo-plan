// The exterior and interior are installed together. The exterior selector
// owns schoolWing. Moving doors, clock hands, fans, board writing and pupil
// belongings still use their original scene nodes and original transforms.
const classroomProps=new Set([
 'stairHand','schoolLight','pleat','drinkSink','shoeLockers','umbrellaRack',
 'homeroom','classDesk','classChair','satchel','chalkFront','cubbies',
 'libraryRoom','bookshelf0','bookshelf1','bookshelf2','readingDesk','smallLamp',
 'messHall','canteenTable','chairA','returnCart','kitchenBay',
 'artRoom','photoClub','staffRoom','medRoom','broadcastRoom'
]);

const roofProps=new Set([
 'bench','backpack','dailyBooks','deckTable','streetPlanter','pot0','pot1','pot2','pot3',
 'trough0','trough1','trough2','hydrangea0','hydrangea1','hydrangea2','hydrangea3'
]);
const sportsEquipment=new Set(['waterStation','teaBucket','clubBag','bibs']);
const gymProps=new Set(['gymHall','gymTruss','hoop','scoreboard','sportsLight']);
const athleticProps=new Set([
 'athletics','roadOval','fieldStand','spotTower','goalNet','smallGoal',
 'dugout','landingMat','distancePins','trackMarker','hurdleCart'
]);

export function replacesClassroom(name:string,x:number,z:number,y:number):boolean{
 // These three first-floor boards sit directly over the open door leaves.
 if(y===.136&&z===-87.26){
  if(name==='schoolAgenda')return x===52.78835||x===59.21165;
  if(name==='schoolClubs')return x===70.195;
 }
 if(x>=16&&x<=96&&z> -98&&z< -84&&y>=0&&y<7.2)return classroomProps.has(name);
 if(x>47&&x<79&&z> -97&&z< -87&&y>7.21&&y<8)return roofProps.has(name);
 // Keep the two sliding doors and the twenty separate clear transoms.
 if(x>53&&x<101&&z> -158&&z< -125&&y>=0&&y<9)
  return gymProps.has(name)||(name==='bench'&&y===.053&&z===-127.569);
 if(x<=120||x>=230||z<=-218||z>=-38||y<0||y>=.9)return false;
 if(sportsEquipment.has(name))return true;
 if(y>=.1)return false;
 // Only the tree-side benches are rebuilt. Retain the annex and equipment bay seats.
 if(name==='bench')return y===0&&(x===124.215||x===227.239);
 if(name==='lamp')return x===121.614&&y===0;
 if(name==='athletics'||name==='roadOval')return x===177&&y===0&&z===-128;
 return athleticProps.has(name);
}
