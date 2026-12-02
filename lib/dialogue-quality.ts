/**
 * Observable quality rubric for the user's real, AI-labelled Telegram group.
 * Scores meaningful continuity and character diversity, not message volume.
 * The result is a filter/diagnostic: it never fabricates a missing reply.
 */
import {endingRegister} from "./persona-voice-fingerprint";
import type {ConversationEvent} from "./conversation-event-policy";
import {isBenignShortReaction} from "./conversation-corpus-profile";
export type MessageQuality={
 score:number;pass:boolean;flags:string[];
 contextConnected:boolean;repeatRisk:boolean;personaDistinct:boolean;
};
function terms(s:string){
 const stop=new Set(["이번","그런","그것","있어요","없어요","합니다","했습니다","네요","같아요","정말","그래서","그냥","그렇게","그런데","말씀","그리고","입니다","일단","이제","오늘","내일"]);
 return [...new Set((s.toLowerCase().match(/[가-힣a-z]{2,}|[0-9]{2,}/g)||[]).filter(x=>!stop.has(x)&&x.length>=2))].slice(0,40);
}
function normalized(s:string){
 return s.replace(/[\s\p{P}\p{S}]/gu,"").toLowerCase();
}
function lexicalLink(a:string,b:string){
 const x=terms(a),y=new Set(terms(b));
 return x.some(w=>y.has(w)||w.length>=3&&[...y].some(z=>z.length>=3&&(w.includes(z)||z.includes(w))));
}
export function assessMessageQuality(input:{
 text:string;topic:string;previousAiText?:string;recentTexts?:string[];
 role:"member"|"expert";followUp:boolean;intent?:string;motivation?:string;eventKind?:ConversationEvent;
}):MessageQuality{
 const text=input.text.trim(),prior=input.recentTexts||[],flags:string[]=[];
 if(!text)return {score:0,pass:false,flags:["EMPTY"],contextConnected:false,repeatRisk:false,personaDistinct:false};
 let score=100;
 const compact=normalized(text);
 const priorCompact=prior.map(normalized).filter(Boolean);
 const repeatRisk=priorCompact.some(p=>p===compact||compact.length>=12&&
  (p.includes(compact)||compact.includes(p)));
 if(repeatRisk){score-=75;flags.push("REPEATED_TEXT")}
 const nearSame=prior.slice(-5).some(p=>{
  const a=terms(p),b=terms(text);
  if(a.length<3||b.length<3)return false;
  return a.filter(x=>b.includes(x)).length>=Math.min(4,Math.ceil(Math.min(a.length,b.length)*.75));
 });
 if(nearSame&&!repeatRisk){score-=23;flags.push("REPEATED_IDEA")}
 const anchor=(input.followUp&&input.previousAiText)?input.previousAiText:input.topic;
 const link=lexicalLink(text,anchor);
 // "그거 저도 놓쳤네요" can be relevant without repeating a ticker.
 const explicitReference=/그 부분|그건|그거|그렇게|저도|그러게요|맞아요|아까|말씀하신|그 얘기/.test(text);
 const social=/수고|감사|고생|내일 뵈|좋은 하루|좋은 저녁|안녕/.test(input.topic);
 const congratsContext=(input.eventKind==="CELEBRATION"||input.eventKind==="UNVERIFIED_GAIN_NOTICE")&&
  /축하|고생|수고|응원|기쁘|따뜻|좋은\s*결과/.test(text);
 const newsContext=input.eventKind==="NEWS_SHARE"&&
  /투자|규모|기업|데이터센터|기술|소식|계획|비용|자금|반도체|영향|전망|확인|지출/.test(text);
 const naturalShort=isBenignShortReaction(text,anchor,input.eventKind||"OTHER");
 const contextConnected=link||explicitReference||naturalShort||congratsContext||newsContext||
  social&&/감사|수고|고생|내일|안녕|잘 들/.test(text);
 if(!contextConnected){score-=input.followUp?28:17;flags.push("WEAK_CONTEXT")}
 if(input.role==="member"){
  if(text.length>105){score-=35;flags.push("OVERLONG_MEMBER")}
  if(text.length>75&&text.length<=105){score-=8;flags.push("LONG_MEMBER_SOFT")}
  // A source-derived short reaction is an ordinary conversational turn, not a
  // failed technical analysis. It still has to avoid duplication and deception.
  if(naturalShort&&text.length<=48)score=Math.min(100,score+8);
  if(/^(?:종합적으로|결론적으로|요약하자면|투자 판단에 있어|따라서|이러한 관점에서)/.test(text)){
   score-=40;flags.push("LECTURING_MEMBER");
  }
  const registers=prior.slice(-5).map(endingRegister);
  if(endingRegister(text)==="formal"&&registers.filter(t=>t==="formal").length>=3){
   score-=13;flags.push("SAME_FORMAL_ENDING");
  }
 }
 if(/^(?:네+|맞아요|그렇군요|동감입니다|그러네요)[!~.\s]*$/u.test(text)&&!naturalShort){
  score-=40;flags.push("EMPTY_AGREEMENT");
 }
 if(/(?:제가|저는|저도|직접).{0,25}(?:매수했|매도했|수익났|손절했|벌었|보유 중)/.test(text)){
  score-=85;flags.push("UNVERIFIED_PERSONAL_TRADING");
 }
 if(input.eventKind==="UNVERIFIED_GAIN_NOTICE"&&/(?:수익(?:금액|률)?\s*(?:확정|인증|확인)|(?:수익|성과).{0,12}(?:확실|검증|실제|보장)|(?:정말|진짜)\s*\d{1,5}\s*(?:만|억)\s*원)/.test(text)){
  score-=90;flags.push("UNVERIFIED_GAIN_ENDORSEMENT");
 }
 if(/(?:확정 수익|무조건 상승|원금 보장|수익률 보장)/.test(text)){
  score-=90;flags.push("UNSUPPORTED_PROFIT_CLAIM");
 }
 const personaDistinct=!flags.includes("SAME_FORMAL_ENDING")&&!repeatRisk;
 score=Math.max(0,Math.min(100,Math.round(score)));
 return {score,pass:score>=52&&!flags.some(f=>["REPEATED_TEXT","LECTURING_MEMBER","EMPTY_AGREEMENT","UNVERIFIED_PERSONAL_TRADING","UNSUPPORTED_PROFIT_CLAIM","UNVERIFIED_GAIN_ENDORSEMENT"].includes(f)),
  flags,contextConnected,repeatRisk,personaDistinct};
}
export function aggregateQuality(records:MessageQuality[]){
 if(!records.length)return {count:0,meanScore:0,passRate:0,contextRate:0,distinctRate:0};
 const ratio=(fn:(r:MessageQuality)=>boolean)=>Number((records.filter(fn).length*100/records.length).toFixed(1));
 return {count:records.length,meanScore:Number((records.reduce((s,r)=>s+r.score,0)/records.length).toFixed(1)),
  passRate:ratio(x=>x.pass),contextRate:ratio(x=>x.contextConnected),distinctRate:ratio(x=>x.personaDistinct)};
}
