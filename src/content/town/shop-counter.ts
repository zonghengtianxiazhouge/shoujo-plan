import { MINUTE } from "../../life/types.ts";

// Virtual minutes required to step up, pay and clear the till. Browsing
// can overlap. The cashier cannot serve two people at once; a shopper
// ready much earlier needn't wait for someone still choosing groceries.
export const tillMinute=1;
export const coffeeService=1.25;
export const paymentSeconds=60*tillMinute-2;
export const singlePurchase=5;
export const shoppingMinutes:Readonly<Record<string,number>>={
  loaf:2.25,pantry:8,staples:singlePurchase,fresh:singlePurchase,"restock-soap":singlePurchase,
  "buy-bento":singlePurchase,milk:singlePurchase,pudding:singlePurchase
};
export function checkoutMinutes(ordinary:number,paying:readonly number[],span=tillMinute){
 // Compare exact intervals; the next customer may finish at the very
 // millisecond the previous one steps up, without losing a whole turn.
 let end=Math.round(ordinary*MINUTE);
 const service=Math.round(span*MINUTE);
 for(const occupied of paying.map(n=>Math.round(n*MINUTE)).sort((a,b)=>a-b)){
   if(end+service<=occupied)break;
   end=Math.max(end,occupied+service);
 }
 return end/MINUTE;
}
