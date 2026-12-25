/* 窗风 05 · 晴刻。数字单独勾线；100 单位高，圆弧有两单位的视觉超出。 */
const aoniwaFigures: Record<string,readonly [number,string]> = {
 '0':[61,'M30-2C49-2 59 18 59 49C59 79 48 102 30 102C11 102 1 82 1 51C1 22 12-2 30-2ZM30 2C17 2 13 23 13 49C13 75 17 98 30 98C43 98 47 76 47 51C47 25 43 2 30 2Z'],
 '1':[39,'M1 16C10 13 18 7 23-1L26-1L26 88Q26 97 39 97L39 100L0 100L0 97C11 97 15 95 15 87L15 15L2 20Z'],
 '2':[58,'M1 97C7 81 23 66 33 53C41 43 45 33 45 24C45 10 39 3 28 3C18 3 10 10 10 16C10 20 16 19 16 25C16 29 13 32 9 32C4 32 1 28 2 21C3 8 16-2 30-2C46-2 57 7 57 23C57 38 47 49 35 60Q17 76 9 91Q18 87 31 89C50 92 53 90 57 78L60 79L55 100C40 104 20 91 4 101Z'],
 '3':[56,'M3 22C3 10 15-2 31-2C45-2 55 6 55 18C55 30 45 40 31 46C48 47 57 56 57 70C57 88 43 102 24 102C12 102 1 96 1 87C1 83 4 80 8 80C12 80 15 83 15 87C15 94 18 98 27 98C38 98 45 88 45 73C45 55 35 48 19 51L16 52L15 48C33 44 43 33 43 19C43 9 38 3 28 3C18 3 11 10 11 15C11 18 16 18 16 23C16 27 13 30 9 30C5 30 3 27 3 22Z'],
 '4':[64,'M0 69L44-1H52V68H64L62 74H52V89Q52 97 63 97V100H27V97Q41 97 41 89V74H0ZM6.5 68H41V12Z'],
 '5':[54,'M10 0C24 4 42 3 53-1L54 1L50 10Q32 16 13 11L10 41Q17 37 26 37C45 37 56 49 56 67C56 88 40 102 23 102C11 102 0 96 0 87C0 83 3 80 7 80C11 80 14 83 14 87C14 94 17 98 25 98C36 98 44 87 44 69C44 47 29 35 8 48L5 46Z'],
 '6':[58,'M53 1C30 7 15 26 13 53C19 45 26 41 35 41C49 41 59 53 59 70C59 88 47 102 30 102C12 102 1 86 1 61C1 29 22 4 52-2ZM12.7 64C12.7 84 19 98 31 98C41 98 47 87 47 71C47 54 41 46 31 46C23 46 16 52 13 60Z'],
 '7':[57,'M4 0H58V4C37 42 30 66 28 100L15 102C19 70 32 42 51 10H19C8 10 6 13 3 23H0Z'],
 '8':[57,'M18 48C7 42 2 34 2 24C2 9 14-2 30-2C45-2 55 7 55 20C55 31 49 38 38 44C51 51 58 60 58 73C58 89 45 102 28 102C12 102 0 92 0 77C0 64 6 56 18 48ZM34 42C42 36 46 29 46 20C46 9 39 2 29 2C18 2 12 10 12 19C12 30 20 36 34 42ZM22 51C13 57 10 66 10 76C10 90 18 98 29 98C40 98 48 89 48 78C48 65 38 59 22 51Z'],
 '9':[59,'M6 99C29 93 44 74 46 47C40 55 33 59 24 59C10 59 0 47 0 30C0 12 12-2 29-2C47-2 58 14 58 39C58 71 37 96 7 102ZM46.3 36C46.3 16 40 2 28 2C18 2 12 13 12 29C12 46 18 54 28 54C36 54 43 48 46 40Z'],
 ':':[20,'M10 24Q11 32 18 34Q11 36 10 44Q9 36 2 34Q9 32 10 24ZM10 66Q11 74 18 76Q11 78 10 86Q9 78 2 76Q9 74 10 66Z']
};
function drawFigures(text:string,space=10){
 let x=0;
 const figures=Array.from(text,c=>{
   const [width,path]=aoniwaFigures[c]!;
   const node=`<path transform="translate(${x} 0)" ${c===':'?'fill="var(--hour-light)"':''} d="${path}"/>`;
   x+=width+space;
   return node;
 });
 return {width:x-space,ink:figures.join('')};
}
export function clockFace(time:string){
 const {width,ink}=drawFigures(time);
 return `<span class="clock-label">${time}</span><svg class="figures" viewBox="-2 -3 ${width+4} 106" aria-hidden="true"><g fill="currentColor" stroke="none" fill-rule="evenodd">${ink}</g></svg>`;
}
export function dialNumber(text:string,x:number,y:number){
 const {width,ink}=drawFigures(text,13);
 return `<g transform="translate(${x} ${y}) scale(.209) translate(${-width/2} -50)">${ink}</g>`;
}
