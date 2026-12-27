import { bookmarkClue, mioPart, rinaPart } from "../content/town/moments.ts";
import { bookPrice, weekEnvelope } from "../content/town/stock.ts";
import type { albumMedia } from "../presentation/album-media.ts";
import type { Clipping, Illustration } from "./scrapbook.ts";

type Key=keyof typeof albumMedia;
type Print={button:string;stamp:string}&(
  |{background:Key;figure:Key}
  |{still:Key;second?:Key}
);
export const prints:Record<Illustration,Print>={
  "after-school":{button:"看放学后",stamp:"放学后",background:"classroom",figure:"pair"},
  "in-class":{button:"看小剧场",stamp:"课上",still:"pause",second:"relief"},
  "book-bought":{button:"看书店那幕",stamp:"镇上书店",background:"shop",figure:"variants"},
  "book-wait":{button:"看书店那幕",stamp:"镇上书店",background:"shop",figure:"variants"},
  mystery:{button:"看小剧场",stamp:"澪的公寓",still:"mystery"},
  retake:{button:"看小剧场",stamp:"澪的书桌",still:"retake"},
  lunch:{button:"看午休",stamp:"学校食堂",still:"lunch"},
  library:{button:"看换笔记",stamp:"学校图书馆",still:"library"},
  checkout:{button:"看小剧场",stamp:"街角便利店",still:"checkout"},
};

export type AlbumLine={speaker:string;text:string};
const scene=(text:string)=>({speaker:"旁白",text});

// Quotations are whole, delivered lines from this particular clipping.
// Never put a sentence in her mouth just because the scene has a picture.
export function albumLines(art:Illustration,item:Clipping):AlbumLine[]{
  const recall=(match:RegExp,otherwise:AlbumLine)=>{
    const found=item.conversations.find(t=>t.reply.length<=62&&match.test(t.reply));
    return found?{speaker:found.speaker+"　·　当时的回话",text:found.reply}:otherwise;
  };
  switch(art){
    case "after-school":return [
      scene("放学后，澪和莉奈留在教室核对分工。"),
      recall(new RegExp(rinaPart),scene("澪写下「"+mioPart+"」。莉奈那一栏也有了字：「"+rinaPart+"」。")),
    ];
    case "in-class":return [
      scene(item.line),recall(/图表不用我画|不用我画图表|只看自己那一栏/,scene("「"+rinaPart+"」在莉奈那一栏。澪只要看自己那一栏就好。")),
    ];
    case "book-bought":return [
      scene("烫金的月牙下，屋子里亮着几扇小窗。"),
      recall(/买回来了|带回来了|买了本|买下了/,scene("澪把这本推理小说抱在怀里，带出了书店。")),
    ];
    case "book-wait":return [
      scene("书架前，澪又算了一遍。这周的饭钱得先留下 "+weekEnvelope+" 元。"),
      recall(/没买|饭钱/,scene("那本 "+bookPrice+" 元的推理小说，这回还是留在了店里。")),
    ];
    case "mystery":return [
      scene("澪把书举到了鼻尖。书页间露出一小截黄纸。"),
      recall(/停电.*门铃/,{speaker:"澪　·　夹在书里的便签",text:bookmarkClue}),
    ];
    case "retake":return [
      scene("澪把你们写的那张便签翻了个面，正好盖住解法。"),
      recall(/自己算.*卡|盖住.*解法/,item.note?.postscript?
        {speaker:"澪　·　便签的最后一行",text:item.note.postscript}:scene(item.line)),
    ];
    case "lunch":return [
      scene("桌上放着两只白杯子。澪抬起头。"),
      recall(/坐在我对面|坐在一起|坐到我对面/,scene("今天，坐在她对面的是千夏。")),
    ];
    case "checkout":return [
      scene("牛奶盒还没拆。澪先把卷起来的小票举到眼前。"),
      recall(/草莓牛奶.*[块元]|上回.*[块元].*这回/,item.previousPurchase&&item.purchase?
        scene("上次那盒是 "+item.previousPurchase.paid+" 元。今天这张小票上，印着 "+item.purchase.paid+" 元。"):scene(item.line)),
    ];
    case "library":return [
      scene("诗织把本子转了半圈，手指停在画了线的那一行。"),
      recall(/换过.{0,6}笔记|换过啦|换了读书笔记/,scene(item.line)),
    ];
  }
}
