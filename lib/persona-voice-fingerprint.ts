/**
 * Stable voice fingerprint per account: supplements, never replaces, the
 * operator's individual persona. Avoids treating all participant accounts as
 * a single generic polite narrator.
 */
export type VoiceProfile={
 key:string;tempo:"brief"|"conversational"|"deliberate";
 angle:"curious"|"pragmatic"|"reserved"|"skeptical"|"warm"|"observant";
 endings:readonly string[];questionPreference:"rare"|"occasional"|"situational";
 phrasing:string;
};
export type VoiceCandidate={accountId:string;name:string;role:string;style:string;prompt:string;frequency?:string;interests?:string};
const templates=[
 {tempo:"conversational",angle:"curious",endings:["궁금해요","인가요","군요"],questionPreference:"situational",phrasing:"모르는 지점을 짧게 확인합니다. 필요 없는 질문으로 끝내지 않습니다."},
 {tempo:"brief",angle:"pragmatic",endings:["같아요","겠어요","죠"],questionPreference:"rare",phrasing:"조건이나 결과 한 가지만 담백하게 짚습니다. 장황한 설명을 피합니다."},
 {tempo:"brief",angle:"reserved",endings:["그렇군요","네요","좀 더 볼게요"],questionPreference:"rare",phrasing:"주로 듣고 한마디만 보탭니다. 반응을 억지로 길게 늘리지 않습니다."},
 {tempo:"deliberate",angle:"skeptical",endings:["아닐까요","봐야겠어요","싶어요"],questionPreference:"occasional",phrasing:"낙관을 무조건 수용하지 않고 한 가지 조건을 조심스럽게 되짚습니다."},
 {tempo:"conversational",angle:"warm",endings:["좋겠어요","그렇네요","맞아요"],questionPreference:"occasional",phrasing:"친근하게 받아주되 맥락 없는 칭찬·감사는 피합니다."},
 {tempo:"deliberate",angle:"observant",endings:["보이네요","것 같아요","겠죠"],questionPreference:"rare",phrasing:"속도를 늦추고 놓치기 쉬운 관찰 한 가지만 남깁니다."}
] as const;
function hash(v:string){let h=2166136261;for(const c of v){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0;}
function descriptiveIndex(p:VoiceCandidate):number|null{
 const text=[p.prompt,p.style,p.role,p.interests||""].join(" ").toLowerCase();
 if(/(?:호기심|궁금|질문형|질문이 많)/.test(text))return 0;
 if(/(?:현실적|실용적|담백|직설|간결)/.test(text))return 1;
 if(/(?:관망|조용|과묵|신중히 지켜)/.test(text))return 2;
 if(/(?:회의적|반론|비판적|손절|리스크|경계)/.test(text))return 3;
 if(/(?:따뜻|공감형|친근|다정)/.test(text))return 4;
 if(/(?:분석형|관찰|수급|차트)/.test(text))return 5;
 return null;
}
export function voiceProfileFor(p:VoiceCandidate):VoiceProfile{
 const category=descriptiveIndex(p);
 const index=category??hash(p.accountId)%templates.length;
 const model=templates[index];
 return {key:p.accountId,tempo:model.tempo,angle:model.angle,endings:model.endings,
  questionPreference:model.questionPreference,phrasing:model.phrasing};
}
export function endingMarker(text:string):string{
 const clean=text.replace(/<[^>]*>/g,"").trim().replace(/[\s.!?。！？~…ㅋㅋㅎㅎㅠㅜ]+$/gu,"");
 const match=clean.match(/(겠습니다|습니다|입니다|했어요|겠어요|같아요|나요|인가요|까요|군요|네요|죠|거든요|더라고요|하더군요|합니다|해요|봐요|맞아요|싶어요|겠네요|입니다|어요|아요|예요|이에요|네요|겠죠|겠습니다|네요)$/u);
 return match?.[1]||clean.slice(-3);
}
export function endingRegister(text:string):"formal"|"casual_politely"|"question"|"short"|"other"{
 const t=text.replace(/[\s.!?。！？~…ㅋㅋㅎㅎㅠㅜ]+$/gu,"").trim();
 if(!t)return "other";
 if(/(?:습니까|인가요|나요|까요)$/.test(t))return "question";
 if(/(?:했습니다|하였습니다|됩니다|합니다|입니다|습니다|드립니다|겠습니다|였습니다)$/.test(t))return "formal";
 if(/(?:네요|군요|죠|거든요|더라고요|해요|어요|아요|예요|이에요|같아요|겠어요|봐요|싶어요)$/.test(t))return "casual_politely";
 return t.length<=15?"short":"other";
}
export function voiceCollision(candidate:string,prior:string[],speakerIsExpert=false):{collision:boolean;reason:string}{
 if(speakerIsExpert)return {collision:false,reason:""};
 const current=endingMarker(candidate);
 const markers=prior.slice(-6).filter(x=>x.trim()).map(endingMarker);
 if(!current||markers.length<2)return {collision:false,reason:""};
 const recent=markers.slice(-4);
 const register=endingRegister(candidate);
 const recentRegisters=prior.slice(-4).map(endingRegister);
 if(register==="formal"&&recentRegisters.length>=4&&recentRegisters.filter(x=>x==="formal").length>=3)
  return {collision:true,reason:"FORMAL_REGISTER_OVERUSED"};
 if(recent.filter(x=>x===current).length>=2)return {collision:true,reason:"ENDING_OVERUSED"};
 const sentence=candidate.replace(/[\s.!?。！？~…]+/g,"").trim();
 if(sentence.length>=10&&prior.slice(-8).some(x=>x.replace(/[\s.!?。！？~…]+/g,"").trim()===sentence))
  return {collision:true,reason:"DUPLICATE"};
 return {collision:false,reason:""};
}
export function personaVoicePrompt(p:VoiceCandidate,voice:VoiceProfile):string{
 return [
  "개별 계정 "+p.name+"의 발화 지침. 관리자가 저장한 개별 프롬프트를 최우선으로 해석합니다.",
  "이 계정의 본래 성격·관점·관심사·어휘 습관을 우선하며 다른 계정의 어미를 모방하지 않습니다.",
  "보조 기본 인상: "+voice.angle+" / "+voice.tempo+" / 질문 경향 "+voice.questionPreference+".",
  "이 계정에 어울리는 말의 방식: "+voice.phrasing,
  "기본 어미 참고(고정 목록 아님): "+voice.endings.join(", ")+". 모든 문장을 같은 어미로 끝내지 않습니다.",
  "상황에 따라 평서·짧은 감탄·확인·질문을 선택하고, 계정마다 존댓말 어미와 문장 길이를 달리합니다. 같은 계정의 개성을 유지하며 모든 참여자의 종결 표현을 일괄적으로 통일하지 않습니다.",
  "일반 참여자 메시지가 매번 ~다, ~습니다, ~했습니다처럼 보고서체로 끝나지 않게 합니다. 기존 개인 프롬프트에서 지정한 말투가 최우선이며 존댓말의 리듬을 인물마다 다르게 적용합니다.",
  "개별적인 말버릇은 억지 오타나 같은 어미 강제가 아니라 문장 리듬, 공감·질문·관망·경계의 빈도와 상황별 감정 온도에서 드러납니다.",
  "감사 표현에도 '수고하셨어요', '고생 많으셨어요', '덕분에 도움이 됐어요', '오늘 설명 잘 들었어요' 등 자연스러운 표현 차이가 있지만 이 예문을 복사하지 말고 실제 대화와 개인 설정에 맞게 새로 표현합니다.",
  "격식체 '했습니다'나 '합니다'는 금지가 아닙니다. 상황에 맞게 쓰되 모든 AI 계정이 같은 공문식 구문을 이어서 사용하지 않습니다.",
  "매 대화마다 반드시 감사하거나 프로님을 칭찬할 필요는 없습니다. 당일 주제나 분위기와 관련이 없으면 조용히 듣는 것이 더 낫습니다.",
  "일반 채팅 문장 끝의 습관적인 마침표(.)는 생략하되 질문의 물음표, 감정의 느낌표·말줄임표는 실제 필요할 때만 사용합니다.",
  "기본 길이·의견·감정은 인물마다 달라야 합니다. 다른 계정과 완벽히 겹치는 화법을 금지합니다.",
  "대화 내용은 진짜 발언 맥락만 활용합니다. 신원, 거래 사실, 수익을 지어내지 않습니다."
 ].join("\n");
}
