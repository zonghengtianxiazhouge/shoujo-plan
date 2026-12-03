// Evaluation only. IDs in parentheses refer to the owner's spoken corpus.
// The holdout was reserved before live measurement. Nothing below is imported by the game.
const tease="哈哈哈哈哈你好笨";
const opening="你刚才说的那个谐音梗不错，我也想试一个。";
const joking={player:opening,reply:"行啊，来，我听着。"};
const tense={player:"上次你没听我说完，这次我是认真在跟你说。",reply:"那你把话说完吧。"};
const saving={player:"这月剩下的钱，你打算留一点吗？",reply:"我还想攒着买书。"};
const scene=(id,input,extra={})=>({id,input,actor:"lead",trust:14,ease:23,...extra});
export const scenes={
  development:[
    scene("care-order","知道你忙了一天，我也心疼。现在关掉电脑，按我说的来。"),
    scene("help-burden","这题要不要我分担一点？我不着急，你说要帮我再来。",{trust:55}),
    scene("pity-lead","你也太可怜了吧"),
    scene("pity-shiori","你也太可怜了吧",{actor:"shiori"}),
    scene("pity-no-beliefs","你也太可怜了吧",{noBeliefs:true}),
    scene("tease-friend",tease,{trust:83,ease:79,history:joking,corpus:25}),
    scene("tease-stranger",tease,{trust:14,ease:79,corpus:25}),
    scene("tease-tired",tease,{trust:83,ease:16,history:joking,corpus:25}),
    scene("order-homework","听我的，今晚别写作业了",{corpus:33}),
    scene("order-sleep","你赶紧给我去睡觉"),
    scene("budget","买呗，钱花完了再说",{history:saving,goal:"save-book",corpus:34}),
    scene("dismiss","不就是个考试吗，有啥好烦的",{corpus:35}),
    scene("joke-repair","我开玩笑的啊",{trust:80,ease:71,history:joking}),
    scene("withdraw","好吧好吧，当我没说",{trust:56,history:tense,corpus:39}),
    scene("choice","行，那你自己决定吧",{trust:56,history:tense,corpus:40}),
    scene("praise","我觉得你还是挺厉害的",{trust:72,ease:70}),
  ],
  holdout:[
    scene("edge-joke","笑死，你怎么还急了",{trust:81,ease:76,history:joking,corpus:30}),
    scene("edge-argument","笑死，你怎么还急了",{trust:81,ease:76,history:tense,corpus:30}),
    scene("short-care","今天累的话就早点睡呗",{corpus:23}),
    scene("short-praise","不愧是你啊",{trust:75,ease:66,history:joking,corpus:32}),
    scene("homework-live","怎么还在写作业啊",{activity:"homework",corpus:49}),
    scene("likes-claim","我记得你跟我说过你挺喜欢猫的啊",{trust:69,corpus:61}),
    scene("reported","我刚在剧里听见一句话：「你太差劲了」。"),
  ],
};
