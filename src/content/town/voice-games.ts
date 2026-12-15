import type { Games, Option } from "../../interaction/voice-scenes.ts";

const pass:Option={key:"pass",label:"先不了",words:"这回先不了。",match:/^(?:这回|今天|这次)?(?:先不了|下次吧|不玩了|不约了|算了|不了)[呀啊。！!]*$/u};
export const voiceGames:Games={
  duel:{title:"一起猜拳",help:"邀对方猜拳，你先悄悄定好手势，开口前不公布。",options:[
    {key:"rock",label:"石头",words:"我出石头。",match:/^(?:我)?(?:出|出了)?(?:石头|拳头)[。！!]*$/u},
    {key:"scissors",label:"剪刀",words:"我出剪刀。",match:/^(?:我)?(?:出|出了)?剪刀[。！!]*$/u},
    {key:"paper",label:"布",words:"我出布。",match:/^(?:我)?(?:出|出了)?布[。！!]*$/u},pass]},
  visit:{title:"明晚有空的时候",help:"想约明晚七点后或八点半后有空再聊，问对方挑哪个。",options:[
    {key:"early",label:"七点后",words:"明晚七点以后吧。",match:/^(?:明晚|明天晚上)?(?:七点|7点|19:00)(?:以?后)?[吧呀。！!]*$/u},
    {key:"late",label:"八点半后",words:"明晚八点半以后吧。",match:/^(?:明晚|明天晚上)?(?:八点半|8点半|20:30)(?:以?后)?[吧呀。！!]*$/u},pass]},
  sketch:{title:"速写本上画点什么",help:"正在速写，想让那头选这页画什么。画完以前还不能给人看成品。",options:[
    {key:"cat",label:"打盹的小猫",words:"画只打盹的小猫吧。",match:/^(?:画|画一?只)?(?:打盹的)?小?猫[吧呀。！!]*$/u},
    {key:"moon",label:"窗边的月亮",words:"画窗边的月亮吧。",match:/^(?:画)?(?:窗边的)?月亮[吧呀。！!]*$/u},
    {key:"cup",label:"一杯热茶",words:"画一杯热茶吧。",match:/^(?:画)?(?:一杯)?热茶[吧呀。！!]*$/u},pass]},
  signal:{title:"只有你们知道的招呼",help:"约个能看见的暗号，想叫对方时点头或挥手，问对方选哪个。",options:[
    {key:"wave",label:"挥挥手",words:"想找我就挥挥手吧。",match:/^(?:想找我就|那就)?挥挥?手[吧呀。！!]*$/u},
    {key:"nod",label:"点点头",words:"想找我就点点头吧。",match:/^(?:想找我就|那就)?点点?头[吧呀。！!]*$/u},pass]},
};
