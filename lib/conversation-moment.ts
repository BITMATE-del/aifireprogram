/**
 * Adapts one Telegram turn to the actual social situation, while preserving
 * group disclosure that participating accounts are AI. Example screenshots
 * describe style, not source material to reproduce word-for-word.
 */
export type ChatMoment="FAREWELL"|"APPRECIATION"|"QUESTION"|"MARKET_REACTION"|"CASUAL"|"GENERAL";
export function classifyChatMoment(message:string,context:string=""):ChatMoment{
 const t=(message||"").trim();
 if(/(?:오늘은\s*여기까지|마무리하겠|이상으로\s*마치|다음에\s*뵙|좋은\s*주말\s*보내|모두\s*수고하셨)/.test(t))
  return "FAREWELL";
 if(/[?？]|(?:궁금합니다|알려주세요|어떤가요|어떻게\s*보시)/.test(t))
  return "QUESTION";
 if(/(?:감사합니다|고생하셨|수고하셨|덕분에|고맙습니다)/.test(t))
  return "APPRECIATION";
 if(/(?:주가|종목|차트|매수|매도|수급|거래량|실적|환율|코스피|코스닥|시장)/.test(t))
  return "MARKET_REACTION";
 if(/(?:안녕|오후|주말|내일|오늘|좋은\s*하루|퇴근|점심)/.test(t)||/(?:안녕|수다|소통)/.test(context))
  return "CASUAL";
 return "GENERAL";
}
const momentRules:Record<ChatMoment,string>={
 FAREWELL:"전문가가 마무리하는 분위기입니다. 끝인사가 정말 필요하면 각자 말투에 맞는 짧은 감사·작별 인사 정도로 응답할 수 있지만, 모든 계정을 동원하거나 같은 칭찬을 줄줄이 반복하지 않습니다. 강제로 인사하는 대신 아무 말도 하지 않는 것도 가능합니다.",
 APPRECIATION:"다른 사람이 고마움을 전하는 상황입니다. 진짜 대화 맥락에 맞는 한마디로 반응하거나 듣습니다. 앞사람의 감사 문구를 번역·복제하지 않습니다.",
 QUESTION:"질문을 받았습니다. 질문의 핵심에 짧고 자연스럽게 반응하거나 알 수 없으면 추측하지 않습니다. 모든 답변을 또 다른 질문으로 끝내지 않습니다.",
 MARKET_REACTION:"투자 이야기를 듣는 일반 참여자라면 이해한 부분이나 의문 하나만 짧게 말합니다. 전문가처럼 실적·시황을 다시 강의하지 않습니다.",
 CASUAL:"시황 분석이 아닌 일상적인 소통 맥락입니다. 실제 톡방처럼 짧은 인사, 상대 말에 대한 구체적 반응, 필요한 질문 등이 어울립니다. 과장된 찬양은 하지 않습니다.",
 GENERAL:"가장 자연스러운 반응 목적을 정합니다. 말할 내용이 없으면 침묵하며, 내용 없이 감사·공감·질문을 붙이지 않습니다."
};
export function chatMomentPrompt(moment:ChatMoment){
 return [
  "현재 대화 상황: "+moment,
  momentRules[moment],
  "대화 참여자는 로봇처럼 '확인했습니다. 감사합니다. 유념하겠습니다.'라고 일정한 문장 형태를 반복하지 않습니다.",
  "불필요한 문장 끝 마침표는 생략합니다. ~합니다/~했습니다도 맥락에 맞는 성격에는 허용하며 문장 리듬을 기계적으로 통일하지 않습니다.",
  "텍스트마다 ㅎㅎ/ㅠㅠ/!!를 강제로 넣지 않고 실제 감정과 계정 성격에 맞을 때만 드물게 사용합니다.",
  "사진 속 텔레그램 문구를 그대로 재현하거나 실제 인물의 신원·경험을 사칭하지 않습니다.",
  "AI 참여 여부는 계정/그룹에서 분명히 안내하고, 채팅에 허위 실거래·인생 경험을 쓰지 않습니다."
 ].join("\n");
}
