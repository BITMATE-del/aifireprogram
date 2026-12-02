/**
 * v6 conversation event intent. Reactions are not restricted to questions.
 * Classifies the operator's shared news, market view, milestones and congratulations
 * without treating a posted account balance or income claim as verified evidence.
 */
export type ConversationEvent="QUESTION"|"NEWS_SHARE"|"MARKET_VIEW"|"CELEBRATION"|"UNVERIFIED_GAIN_NOTICE"|"ANNOUNCEMENT"|"SOCIAL"|"OTHER";
export type EventReactionPlan={
 kind:ConversationEvent;reason:string;allowedPurposes:string[];
 guidance:string;requiresVerification:boolean;socialEngagement:boolean;
};
const patterns={
 gain:/(?:수익\s*(?:금액|률|인증|소감)|투자금액|마감금액|정산금액|익절\s*(?:금액|인증)|\d{1,4}\s*(?:만|억)\s*원.{0,20}(?:수익|벌었))/i,
 celebrate:/(?:축하(?:드립니다|드려요|합니다|해요|해주|드릴)|기쁜\s*소식|좋은\s*결과|기념|함께\s*기뻐)/i,
 news:/(?:속보|기사|뉴스|보도|발표|전망|예상|투자비용|투자\s*(?:규모|계획)|자본적\s*지출|데이터센터|마이크로소프트|구글|아마존|메타|오라클|빅테크|수백조)/i,
 market:/(?:종목|차트|수급|코스피|코스닥|주가|실적|거래량|상승|하락|반등|반도체|시장|외국인|저항선|지지선|박스권|손절|매수세)/i,
 social:/(?:안녕|수고|고생|감사|점심|저녁|주말|편안한|고마|내일\s*뵙|오늘\s*하루)/i,
 announcement:/(?:공지|안내|진행합니다|예정입니다|오픈합니다|시작합니다|마감합니다|입장\s*안내)/i
};
export function classifyConversationEvent(message:string):EventReactionPlan{
 const text=message.trim().slice(0,6000);
 let kind:ConversationEvent="OTHER";
 if(patterns.gain.test(text)&&patterns.celebrate.test(text))kind="UNVERIFIED_GAIN_NOTICE";
 else if(patterns.celebrate.test(text))kind="CELEBRATION";
 else if(/[?？]|(?:어떻게\s*보|궁금(?:합니다|해요)|알려주세요|어떤가요|될까요)/.test(text))kind="QUESTION";
 else if(patterns.news.test(text))kind="NEWS_SHARE";
 else if(patterns.market.test(text))kind="MARKET_VIEW";
 else if(patterns.social.test(text))kind="SOCIAL";
 else if(patterns.announcement.test(text))kind="ANNOUNCEMENT";
 const all:Record<ConversationEvent,Omit<EventReactionPlan,"kind">>={
 QUESTION:{reason:"직접 질문이 있어 질문 자체에 응답",allowedPurposes:["ANSWER","CLARIFY","CONDITION"],
  guidance:"실제 질문에 알고 있는 범위에서 답합니다. 이미 답이 나왔다면 중복하지 않습니다.",requiresVerification:false,socialEngagement:false},
 NEWS_SHARE:{reason:"질문이 없는 뉴스·이슈 공유도 토론의 시작이 될 수 있음",
  allowedPurposes:["OBSERVE","NUANCE","CONDITION","ASK"],
  guidance:"전달된 뉴스 중 하나의 구체적 논점만 짚거나 불확실성·관심·영향 범위를 짧게 이야기할 수 있습니다. 새로운 숫자·뉴스를 만들거나 기사를 다시 장문 요약하지 마세요. 여러 기업 이름을 앵무새처럼 나열하지 마세요.",
  requiresVerification:false,socialEngagement:true},
 MARKET_VIEW:{reason:"질문이 없는 시장 분석·의견에도 다른 해석이나 간단한 반응 가능",
  allowedPurposes:["OBSERVE","CONDITION","NUANCE","ASK"],
  guidance:"앞선 시장 의견에서 눈에 띈 지점 하나를 짚고 필요할 때만 짧은 다른 시각이나 의문을 전합니다. 새로운 시황 분석을 강요하지 않습니다.",
  requiresVerification:false,socialEngagement:true},
 CELEBRATION:{reason:"축하·격려가 필요한 상황에 짧은 사교적 반응 고려",
  allowedPurposes:["ACKNOWLEDGE","SOCIAL_REPLY"],
  guidance:"짧고 편안하게 축하·격려하는 것은 가능하지만 사람이 이미 충분히 축하했다면 가세하지 마세요. 공동체에 성과가 많다는 사회적 증거를 조작하지 마세요.",
  requiresVerification:false,socialEngagement:true},
 UNVERIFIED_GAIN_NOTICE:{reason:"수익·투자금액을 포함한 축하 공지이며 숫자와 실적은 미검증",
  allowedPurposes:["ACKNOWLEDGE","SOCIAL_REPLY","CONDITION"],
  guidance:"게시된 금액·수익률·투자 결과는 검증되지 않은 주장입니다. 실적을 확인·보증하거나 자신이 직접 투자해 수익을 얻었다고 꾸미지 마세요. 자연스러운 축하·격려·안부·앞선 참여자의 말에 대한 호응은 여러 턴에 걸쳐 이어질 수 있습니다. AI 계정임을 명확히 표시하고 실제 고객의 자발적 후기처럼 위장하지 마세요.",
  requiresVerification:true,socialEngagement:true},
 ANNOUNCEMENT:{reason:"일정·운영 공지에 대해 필요한 확인·이해 표현 고려",
  allowedPurposes:["ACKNOWLEDGE","ASK","SOCIAL_REPLY"],
  guidance:"공지에서 실제로 확인할 사항이 있을 때만 간단히 질문하거나 내용을 이해했다고 말합니다. 이미 이해되는 일방적인 공지라면 침묵 가능합니다.",
  requiresVerification:false,socialEngagement:true},
 SOCIAL:{reason:"일상 인사·안부에 자연스러운 호응 가능",
  allowedPurposes:["SOCIAL_REPLY","ACKNOWLEDGE"],
  guidance:"실제 사람들의 흐름에 어울리는 짧은 인사만 검토하세요. 모든 AI가 순서대로 같은 인사를 하지 않습니다.",
  requiresVerification:false,socialEngagement:true},
 OTHER:{reason:"유형이 분명하지 않아 질문 여부만으로 판단하지 않음",
  allowedPurposes:["OBSERVE","ASK","ACKNOWLEDGE"],
  guidance:"메시지에 실제 반응할 내용이 있는지 의미·감정·맥락을 살펴봅니다. 내용이 없으면 침묵합니다.",
  requiresVerification:false,socialEngagement:false}
 };
 return {kind,...all[kind]};
}
export function shouldReconsiderEventSilence(args:{
 plan:EventReactionPlan;followUp:boolean;director:boolean;sensitivityLevel:number;
 decision:unknown;turnCount:number;message:string;
}):boolean{
 return args.director&&!args.followUp&&args.sensitivityLevel<=5&&
  args.plan.socialEngagement&&args.message.trim().length>=12&&args.message.trim().length<=6000&&
  args.turnCount===0&&(args.decision==="silent"||args.decision==="reply");
}
export function eventReconsiderationInstruction(plan:EventReactionPlan):string{
 return "이번 글 유형은 "+plan.kind+"입니다. 질문이 없다는 이유만으로 반응을 종료하지 마세요. "+
 plan.guidance+" 한 판단 단계에서는 한 계정의 짧고 의미 있는 발언을 선택합니다. 다음 참여자는 기존 세션 설정과 실제 후속 맥락에 따라 별도로 검토하며, 이미 사람들의 대화가 충분하면 silent로 끝내세요.";
}
