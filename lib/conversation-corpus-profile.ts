/**
 * Source-derived conversation patterns from the uploaded Telegram HTML exports.
 * Source: messages.html (391 visible text entries): 189 non-presenter
 * messages, median 7 chars; excluding exactly "단타"/"익절" (131 entries),
 * median 12 chars, ~98% below 65 chars. Overall median is 37 chars.
 * messages2(1).html: 977 text entries, 58-char overall median.
 * The first is multi-participant; the second is predominantly presenter posts.
 *
 * These are length/rhythm priors, not phrases to copy, proof of independent
 * investor sentiment, or authorization to impersonate human participants.
 */
export const CORPUS_BEHAVIOR_PROFILE={
 version:"telegram-user-corpus-2026-12-02-v1",
 memberMedianChars:12,
 presenterMedianChars:58,
 memberUnder65Rate:0.98,
 presenterUnder65Rate:0.52,
 memberPreferredRange:[3,40] as const,
 memberLongReplySoftLimit:90,
 minMeaningfulContextChars:2,
 dynamics:[
  "장 상황 보고→짧은 감정 표현→다른 계정의 맞장구→원문 관련 의견",
  "간단한 시장 판단→관망 또는 조건 제시→짧은 질문이나 공감",
  "인사/일상 소통→가벼운 호응→자연스러운 화제 지속 또는 종료",
  "한 계정의 의견→다른 계정의 1문장 반응→앞선 말에 연결된 후속"
 ] as const
};
export function conversationalLengthHint(role:"member"|"expert"):string{
 return role==="member"
  ?"실제 제공된 다인원 텔레그램 자료의 참여자 메시지 반복 단답을 제외한 중앙값도 약 12자입니다. 대체로 3~40자의 짧은 한마디나 한 문장를 선호하고, 상황이 필요하면 더 길게 쓰세요. 질문·정보 요약·감사 표현을 억지로 보태지 않습니다."
  :"전문가 발표는 길어도 되지만, 일반 참여자의 가벼운 반응을 똑같은 보고서체로 만들지 않습니다.";
}
export function conversationRhythmHint(followUp:boolean):string{
 return followUp
  ?"직전 AI가 쓴 마지막 메시지 자체를 독립된 대화 턴으로 다룹니다. 상대 말의 분위기·핵심 단어·감정에 가볍게 호응할 수 있고, 반드시 새로운 시세 정보나 질문이 필요하지 않습니다. 직전 사람이 말하지 않은 경험은 만들지 않습니다."
  :"게시글이 질문형이 아니어도 짧게 한마디 붙이는 커뮤니티 반응이 자연스럽습니다. 발제자의 긴 글을 다시 요약하는 역할이 아닙니다.";
}
export function isBenignShortReaction(text:string,anchor:string,kind:string):boolean{
 const t=text.trim();
 if(t.length<2||t.length>75)return false;
 if(/^(?:ㅋㅋ+|ㅎㅎ+|ㅠㅠ+|ㅜㅜ+|[.!?~\s]+)$/u.test(t))return false;
 // Short expressions observed in source include reaction to a market move,
 // concern, broad agreement, short thanks and general greetings. Require
 // source/topic to make sense so isolated replies aren't blanket approved.
 const market=/(?:장|시장|주가|종목|수급|반도체|뉴스|지수|주식|차트|하락|상승|급등|조정|수익)/.test(anchor);
 const social=/(?:안녕|감사|고생|수고|저녁|점심|주말|하루|축하|화이팅)/.test(anchor);
 if(market&&/(?:장|밀리|눌리|조심|그러게|맞아|공감|수급|흐름|아쉽|걱정|오르|내리|반등|그쵸|인정|ㅋ|ㅎ|ㅠ|ㅜ|그러네요|그렇네요)/.test(t))return true;
 if(social&&/(?:안녕|수고|고생|감사|화이팅|응원|좋겠|축하|저도|맞아요|그러게|ㅎㅎ|ㅋ|힘내)/.test(t))return true;
 if(kind==="SOCIAL"&&/(?:오늘|하루|기분|밥|쉬|저녁|점심|안녕|그러게)/.test(t))return true;
 return false;
}
