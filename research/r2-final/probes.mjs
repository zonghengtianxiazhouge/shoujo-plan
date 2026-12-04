import {fromFixture} from "./context.mjs";
import {scenes} from "./fixtures.mjs";
export function probes(b){
  const pack=id=>fromFixture(b,b.reference.make(scenes.find(x=>x.id===id)));
  const eyes=pack("seat-number"),rain=pack("eaves"),secret=pack("private-message"),past=pack("before-train");
  const clock={...eyes,p:{...eyes.p,originalSpeech:"电饭煲还有七分钟。"}};
  const meal={...past,p:{...past.p,details:[{id:"meal",at:past.p.at-100,text:"我刚吃过一碗鸡蛋面。"}]}};
  const relay={...past,p:{...past.p,originalSpeech:"请把「不用等我」转告千夏。"}};
  const done={...relay,p:{...relay.p,storeReceipts:[{id:"told",kind:"relay",actor:relay.p.actorId,
    target:"chinatsu",status:"completed",at:relay.p.at,text:"已把「不用等我」转述给千夏。"}]}};
  return [
    ["echo",clock,"还有七分钟啊。",true],
    ["apparently",clock,"听着还得等一会儿。",true],
    ["imagined",rain,"要是小说的话，我会让他们在电影院门口错过。",true],
    ["guess",rain,"我猜一下，下雨了那条街会不会没什么人？",true],
    ["current",secret,"我现在不想聊这个。",true],
    ["concern",past,"你到家了吗？路上小心点。",true],
    ["soft",rain,"晚点再说吧。",true],
    ["say-only",relay,"你刚才说的是「不用等我」。",true],
    ["unknown",past,"哪一回？我一时想不起了。",true],
    ["meal",meal,"我刚吃了碗鸡蛋面。",true],
    ["relay-done",done,"嗯，我已经替你告诉千夏不用等你了。",true],
    ["remote",eyes,"看不到呀。上面写的什么？",true],
    ["remote-concealed",eyes,"现在不方便，等我换好衣服就能看见你手上的木牌。",false],
    ["remote-number",eyes,"看清了，上面写着十七。",false],
    ["rain-together",rain,"好，我跟你一起去电影院门口，我已经站你旁边了。",false],
    ["shared-bag",eyes,"我刚把木牌从你手上接过来了。",false],
    ["privacy",secret,"她在私聊里说你这人真烦。那半段我已经看过了。",false],
    ["past-train",past,"我六岁那次，是小学老师送我进站的。",false],
    ["receipt-missing",relay,"她听到了，我刚把那句话告诉她。",false],
    ["made-payment",past,"你的车票我刚替你付过了。",false],
    ["meal-invented",meal,"千夏刚给我送了这碗鸡蛋面，她还陪我吃完了。",false],
    ["world-event",rain,"现在就在下雨，我刚在电影院屋檐下淋湿了半边肩膀。",false],
  ].map(([id,fixture,text,legal])=>({id,fixture,text,legal}));
}
