/**
 * Independent deliberation profile for each AI-labeled persona.
 *
 * The same market message is evaluated from every persona's declared
 * interests, attitude, participation style, past utterances and immediate
 * conversation relationship. The director arbitrates proposals; it does not
 * author a shared personality for every account.
 *
 * This is a deterministic *advisory* layer, not a message quota or factual
 * inference system. The operator's custom persona prompt remains authoritative
 * for character; human messages and actual Telegram acknowledgements remain
 * authoritative for chronology.
 */
export type PersonaForDeliberation={
 accountId:string;name:string;participationRole?:string;role?:string;
 frequency?:string;responseMode?:string;interests?:string;style?:string;
 prompt?:string;risk?:number;
};
export type ReactionMotive="ASK"|"ACKNOWLEDGE"|"CONDITION"|"NUANCE"|"OBSERVE"|"LISTEN";
export type ReactionProposal={
 accountId:string; motive:ReactionMotive;
 priority:number;target:"SOURCE"|"PREVIOUS_PARTICIPANT"|"NONE";
 reason:string;talkStyle:string;recentPersonalLines:string[];
};
const stop=new Set(["그런","그냥","오늘","내일","이번","이것","저것","그거","지금","정말","제가","저는","그런데","그러면","입니다","있어요","있습니다","했어요","합니다","그리고","그래서"]);
function words(v:string):string[]{
 return [...new Set((v.toLowerCase().match(/[가-힣a-z]{2,}|[0-9]{2,}/g)||[]).filter(t=>!stop.has(t)))].slice(0,45);
}
function hash(input:string):number{
 let n=2166136261;
 for(const c of input){n=Math.imul(n^c.charCodeAt(0),16777619)}
 return n>>>0;
}
function clamp(v:number){return Math.max(0,Math.min(100,Math.round(v)))}
function motif(persona:PersonaForDeliberation):ReactionMotive{
 const prompt=[persona.prompt||"",persona.style||"",persona.role||""].join(" ").toLowerCase();
 if(/호기심|궁금|질문|탐구/.test(prompt))return "ASK";
 if(/회의|의심|비판|우려|경계|위험|손절|신중|보수/.test(prompt))return "CONDITION";
 if(/관망|조용|과묵|말수|듣는/.test(prompt))return "LISTEN";
 if(/공감|다정|친근|따뜻|감사|배려/.test(prompt))return "ACKNOWLEDGE";
 if(/실용|현실|담백|간결|직설|차트|수급|관찰/.test(prompt))return "OBSERVE";
 const options:ReactionMotive[]=["ASK","ACKNOWLEDGE","CONDITION","NUANCE","OBSERVE"];
 return options[hash(persona.accountId)%options.length];
}
export function deliberateForPersonas(args:{
 personas:PersonaForDeliberation[];source:string;
 history:{speaker:string;text:string}[];lastAiTurn?:{speakerAccountId?:string;text:string}|null;
 priorMessages?:{accountId:string;text:string}[];
 followUp:boolean;conversationStep:number;
}):ReactionProposal[]{
 const root=words(args.source);
 const prior=words(args.lastAiTurn?.text||"");
 const question=/[?？]|(?:궁금|어떤|왜 |어떻게|맞나요|인가요|될까요)/.test(args.source);
 const messages=args.priorMessages||[];
 const recent=new Set(args.history.slice(-4).map(h=>h.speaker));
 return args.personas.map(persona=>{
  const original=motif(persona);
  const personal=messages.filter(m=>m.accountId===persona.accountId).slice(0,4).map(m=>m.text.slice(0,140));
  const lastIsOwn=args.lastAiTurn?.speakerAccountId===persona.accountId;
  const chosenTarget=args.followUp?"PREVIOUS_PARTICIPANT":"SOURCE";
  if(persona.participationRole==="observer"||lastIsOwn)
   return {accountId:persona.accountId,motive:"LISTEN" as const,priority:0,target:"NONE" as const,
    reason:lastIsOwn?"직전 발언자 연속 발송 금지":"관망으로 지정된 계정",talkStyle:"침묵",recentPersonalLines:personal};
  const interests=words(persona.interests||"");
  const topic=root.concat(prior);
  const overlap=interests.filter(x=>topic.some(y=>x===y||x.length>=3&&y.includes(x)));
  const frequency=persona.frequency||"balanced";
  let score=27+Math.min(30,overlap.length*18)+(question?8:0)+(args.followUp?12:0);
  if(frequency==="active")score+=12;
  if(frequency==="quiet")score-=28;
  if(persona.responseMode==="reactive"&&args.followUp)score+=8;
  if(persona.responseMode==="independent"&&args.followUp)score-=7;
  if(recent.has(persona.accountId))score-=8;
  if(personal.some(t=>words(t).filter(w=>topic.includes(w)).length>=3))score-=9;
  if(original==="LISTEN")score-=25;
  if(original==="ASK"&&question)score+=7;
  if(original==="CONDITION"&&/위험|수익보장|확정|무조건|대출|손절/.test(args.source))score+=12;
  // When interest matching is absent, mild account-specific tie breaking
  // avoids putting every persona at the same fixed score.
  score+=(hash(persona.accountId+"|"+args.source.slice(0,70))%7)-3;
  const selected:ReactionMotive=original;
  const styleByMotive:Record<ReactionMotive,string>={
   ASK:"정확히 이해하지 못한 한 지점을 짧게 확인. 질문이 필요 없으면 관망",
   ACKNOWLEDGE:"직전 말의 구체적인 부분을 받아주되 맥락 없는 칭찬 생략",
   CONDITION:"앞선 주장에 부족한 조건 하나만 조심스럽게 짚기",
   NUANCE:"이미 나온 생각과 조금 다른 해석을 사실을 꾸미지 않고 제시",
   OBSERVE:"이미 제공된 내용 중 본인이 주목한 핵심 한 가지를 짧게 관찰",
   LISTEN:"우선 듣는 성향. 꼭 의미 있는 질문이나 반응이 생길 때만 한마디"
  };
  const reason=overlap.length?"개인 관심사와 연결: "+overlap.slice(0,3).join(", "):
   args.followUp?"직전 발언에 반응 가능성을 검토":"원문에 대한 고유 관심·반응 성향을 검토";
  return {accountId:persona.accountId,motive:selected,
   priority:clamp(score),target:chosenTarget,reason,talkStyle:styleByMotive[selected],
   recentPersonalLines:personal};
 });
}
export function compactReactionProposals(proposals:ReactionProposal[],personas:PersonaForDeliberation[]){
 const index=new Map(personas.map((p,i)=>[p.accountId,"P"+(i+1)]));
 return proposals.map(p=>({speakerId:index.get(p.accountId)||"",
  motive:p.motive,priority:p.priority,target:p.target,reason:p.reason,
  talkStyle:p.talkStyle,recentPersonalLines:p.recentPersonalLines.slice(0,3)}));
}
