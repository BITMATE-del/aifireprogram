/**
 * Telegram Dialogue Engine v1. Based on aggregate patterns from nine operator-
 * supplied HTML exports (2026-10-27..2026-11-30). No personal chat transcripts,
 * member names, purported investment results, or private facts are stored here.
 * 7,582 messages; 6,419 ordinary participant / 893 expert-presenter / 270
 * Deleted Account (excluded from role-specific distribution).
 */
export const TELEGRAM_DIALOGUE_BASELINE = Object.freeze({
 files:9,totalMessages:7582,uniqueDisplayNames:236,
 memberMessages:6419,expertMessages:893,
 memberMedianChars:20,expertMedianChars:159,
 memberUnder30Percent:73.3,memberUnder50Percent:92.5,
 memberMultilinePercent:2.3,expertMultilinePercent:93.3,
 groupMedianGapSeconds:28,shortWindowDifferentSpeakerPercent:93
});

export type DialogueKind="question"|"market_report"|"market_opinion"|"risk"|"social"|"ack"|"other";
export type DialogueAnalysis={
 kind:DialogueKind;
 hasUnansweredQuestion:boolean;
 memberConversationActive:boolean;
 recentTopicContinuity:boolean;
 format:"short_chat"|"brief_response"|"expert_paragraph";
 contextNotes:string[];
};

const market=/(삼성전자|하이닉스|주가|주식|반도체|수급|거래량|실적|시장|증시|코스피|코스닥|금리|환율|상승|하락|종목|매수|매도|지지|저항|금etf|etf|외국인|공시|배당|변동성)/i;
const report=/(브리핑|분석|정리|살펴|전망|업황|흐름|가능성|판단|관찰|참고|결과|영향|때문|확인할|시황)/i;
const highRisk=/(집담보|대부업|빚내|대출받|전재산|몰빵|원금보장|수익보장|손실.*없|무조건.*수익|확정.*수익)/i;
const acknowledgement=/^(?:네+|넵+|넹+|ㅎㅎ+|ㅋㅋ+|감사합니다[!.~ ]*|고맙습니다[!.~ ]*|좋은아침(?:입니다|이에요)?|반갑습니다[!.~ ]*|화이팅[!.~ ]*|굿모닝[!.~ ]*|👏+|👍+|🙏+)$/iu;
const question=/(\?|？|나요\b|까요\b|습니까\b|어떻게|무슨|왜 |어떤|궁금|알려주|될까요|맞나요|보시나요)/iu;
function plain(s:string){return s.replace(/\s+/g," ").trim();}
function canonical(s:string){return plain(s).replace(/[^\p{L}\p{N}]/gu,"").toLowerCase();}
export function classifyDialogueMessage(text:string):DialogueKind{
 const value=plain(text).slice(0,1500);
 if(!value)return "other";
 if(highRisk.test(value))return "risk";
 if(acknowledgement.test(value)||value.length<=3&&!market.test(value))return "ack";
 if(question.test(value))return "question";
 if(market.test(value)&&report.test(value)&&value.length>=65)return "market_report";
 if(market.test(value))return "market_opinion";
 if(/(저녁|점심|식사|주말|날씨|안녕|출근|퇴근|반가)/.test(value))return "social";
 return "other";
}
export function analyzeDialogue(
 text:string, history:{speaker:string;text:string}[]=[],isExpertSpeaker=false
):DialogueAnalysis{
 const kind=classifyDialogueMessage(text);
 const last=history.slice(-8).filter(x=>x&&typeof x.text==="string"&&plain(x.text));
 const texts=last.map(x=>plain(x.text));
 const target=canonical(text);
 const recentTopicContinuity=target.length>=8&&texts.some(x=>{
   const clean=canonical(x);
   return clean.length>=8&&(clean.includes(target.slice(0,Math.min(target.length,12)))||
    target.includes(clean.slice(0,Math.min(clean.length,12))));
 });
 const recentQuestion=[...last].reverse().find(x=>classifyDialogueMessage(x.text)==="question");
 const hasUnansweredQuestion=kind==="question"||
   Boolean(recentQuestion&&!texts.slice(texts.lastIndexOf(plain(recentQuestion.text))+1).some(
    x=>x.length>25&&classifyDialogueMessage(x)!=="ack"));
 const memberConversationActive=last.length>=3&&new Set(last.slice(-4).map(x=>x.speaker)).size>=3;
 const format=isExpertSpeaker?"expert_paragraph":
   kind==="question"||kind==="risk"?"brief_response":"short_chat";
 const contextNotes=[
  "주어진 마지막 메시지의 실제 주제와 이어지는 최근 발언을 먼저 확인하십시오.",
  "한 사람이 짧게 연속 작성한 내용은 맥락상 이어진 발언일 수 있으므로 별개의 독립 토론으로 취급하지 마십시오.",
  "일반 참여자는 과장된 설명 대신 상황에 맞는 짧은 문장을 쓰며, 개인 프롬프트가 다른 계정의 말투를 덮어쓰지 않도록 합니다.",
 ];
 if(kind==="market_report")contextNotes.push("전문가 보고가 질문형이 아니어도 중요한 다른 판단 기준을 한두 마디 더할 수는 있습니다. 다만 단순 칭찬·감사로 답하지 마십시오.");
 if(kind==="risk")contextNotes.push("차입·무리한 투자·확정 수익 주장은 칭찬하거나 성공담처럼 재현하지 말고 사실과 위험을 명확하게 구분하십시오.");
 if(kind==="ack"||kind==="social")contextNotes.push("짧은 인사·감사·사교 발언에는 대부분 침묵하고 인간 참여자의 대화 흐름을 존중하십시오.");
 if(memberConversationActive)contextNotes.push("최근 참여자가 여러 명인 대화입니다. 이미 사람끼리 답을 주고받는 중이라면 AI는 개입을 줄이십시오.");
 if(recentTopicContinuity)contextNotes.push("이미 나온 화제/문장이 반복됩니다. 새로운 근거가 없는 재진술을 차단하십시오.");
 if(hasUnansweredQuestion)contextNotes.push("미해결 질문이 있는지 읽고, 이미 충분히 답이 나왔다면 중복 답변하지 마십시오.");
 return {kind,hasUnansweredQuestion,memberConversationActive,recentTopicContinuity,format,contextNotes};
}
export function buildTelegramDialogueInstructions(analysis:DialogueAnalysis):string{
 const preface=[
  "다음은 9개 텔레그램 HTML의 집계 특성에서 추출한 엔진 기본 대화 규칙입니다. 특정 실제 회원의 문구, 이름, 허위 성과를 따라하지 마세요.",
  "일반 참여자 6,419건: 중앙 길이 20자, 73.3%가 30자 이내, 92.5%가 50자 이내, 줄바꿈은 2.3%. 전문가/대표 893건: 중앙 길이 159자, 줄바꿈 93.3%. 이는 분포 참고치이며 정확한 글자 수를 강제하는 목표가 아닙니다.",
  "일반 참여자는 한 줄의 간단한 반응이 기본이며, 근거가 꼭 필요하면 2~3문장까지 쓸 수 있습니다. 분석형 전문가의 긴 글을 일반 계정이 복제하지 않습니다.",
  "전문가 역할은 데이터·설명이 실제 필요한 경우 문단 구분(실제 개행)을 허용합니다. 한 계정이 문단마다 여러 메시지를 연속 전송하는 것은 허용하지 않습니다.",
  "실제 표본의 연속 메시지 간격 중앙값은 28초이지만, 이를 모든 메시지의 고정 전송 주기로 사용하지 않습니다. 그룹별 텀 설정 및 서버의 예약·충돌·중복 방지가 우선입니다.",
  "부드러운 존댓말의 다양한 어미를 사용하되 억지 오타/이모지/복제된 감탄/질문 남발을 하지 마십시오.",
  "AI 참여 사실은 프로필과 운영 안내로 명확하게 표시합니다. 메시지 본문은 주제에만 자연스럽게 반응하며, 실제 사람의 거래 경험이나 검증되지 않은 수익 성과를 꾸며내지 않습니다.",
  "발언할 의미가 없다면 조용히 끝내는 것도 정상입니다."
 ];
 return [...preface,`현재 입력 분류: ${analysis.kind}. 권장 표현 구조: ${analysis.format}.`,...analysis.contextNotes].join("\n");
}
