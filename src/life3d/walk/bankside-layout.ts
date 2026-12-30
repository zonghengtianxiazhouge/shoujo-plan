// Original bank trees have separate leaf and dogwood sockets. Keep the river
// willows, signal gates, fences and all of the existing woodland untouched.
const bankTree=/^(?:(?:mid_)?(?:tree(?:Wood[0-3]|[0-3])|leafCrown[0-3]|dogwoodSprays)|distantTree(?:Wood[0-3]|[0-3]))$/;

export function replacesBankside(name:string,x:number,z:number,y:number):boolean{
 return y===0&&x>=-679&&x<=-574&&z>=-14&&z<=124&&(x> -628||z<52)&&bankTree.test(name);
}
