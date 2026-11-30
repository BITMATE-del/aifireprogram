export type ConversationSettings={
 minReplies:number;
 maxReplies:number;
 timingMode:"auto"|"fixed";
 fixedDelaySeconds:number;
 autoMinSeconds:number;
 autoMaxSeconds:number;
 observeSeconds:number;
 expirySeconds:number;
 groupCooldownSeconds:number;
 allowFollowups:boolean;
};
export const DEFAULT_CONVERSATION_SETTINGS:ConversationSettings={
 minReplies:0,maxReplies:2,timingMode:"auto",
 fixedDelaySeconds:25,autoMinSeconds:12,autoMaxSeconds:45,
 observeSeconds:10,expirySeconds:180,groupCooldownSeconds:60,
 allowFollowups:true
};
export function normalizeConversationSettings(value:unknown):ConversationSettings{
 const v=value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
 const numeric=(key:keyof ConversationSettings,min:number,max:number,defaultValue:number)=>{
  const x=v[key];
  return Number.isInteger(x)&&typeof x==="number"&&x>=min&&x<=max?x:defaultValue;
 };
 const o=DEFAULT_CONVERSATION_SETTINGS;
 const settings:ConversationSettings={
  minReplies:numeric("minReplies",0,8,o.minReplies),
  maxReplies:numeric("maxReplies",1,8,o.maxReplies),
  timingMode:v.timingMode==="fixed"?"fixed":"auto",
  fixedDelaySeconds:numeric("fixedDelaySeconds",10,600,o.fixedDelaySeconds),
  autoMinSeconds:numeric("autoMinSeconds",10,600,o.autoMinSeconds),
  autoMaxSeconds:numeric("autoMaxSeconds",10,600,o.autoMaxSeconds),
  observeSeconds:numeric("observeSeconds",5,90,o.observeSeconds),
  expirySeconds:numeric("expirySeconds",60,900,o.expirySeconds),
  groupCooldownSeconds:numeric("groupCooldownSeconds",30,3600,o.groupCooldownSeconds),
  allowFollowups:typeof v.allowFollowups==="boolean"?v.allowFollowups:o.allowFollowups
 };
 if(settings.minReplies>settings.maxReplies)settings.minReplies=settings.maxReplies;
 if(settings.autoMaxSeconds<settings.autoMinSeconds)settings.autoMaxSeconds=settings.autoMinSeconds;
 return settings;
}
export function validateConversationSettings(value:unknown):{settings:ConversationSettings|null;error:string|null}{
 if(!value||typeof value!=="object"||Array.isArray(value))return {settings:null,error:"세부설정 형식을 확인해 주세요."};
 const v=value as Record<string,unknown>;
 const validKeys=new Set(Object.keys(DEFAULT_CONVERSATION_SETTINGS));
 if(Object.keys(v).some(k=>!validKeys.has(k))||Object.keys(DEFAULT_CONVERSATION_SETTINGS).some(k=>!(k in v)))
  return {settings:null,error:"세부설정 항목이 누락되거나 지원하지 않는 항목이 있습니다."};
 const s=normalizeConversationSettings(v);
 if(Object.entries(s).some(([k,x])=>v[k]!==x))return {settings:null,error:"설정값의 허용 범위를 확인해 주세요. 최대 발언 1~8명, 최소 발언 0~8명입니다."};
 if(s.minReplies>s.maxReplies||s.autoMinSeconds>s.autoMaxSeconds)
  return {settings:null,error:"최소값은 최대값보다 클 수 없습니다."};
 return {settings:s,error:null};
}
export function nextConversationDelaySeconds(settings:ConversationSettings,seed:number):number{
 if(settings.timingMode==="fixed")return settings.fixedDelaySeconds;
 const range=settings.autoMaxSeconds-settings.autoMinSeconds+1;
 return settings.autoMinSeconds+Math.abs(Math.trunc(seed))%range;
}
