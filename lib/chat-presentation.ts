/**
 * Derived from nine operator-supplied Telegram HTML exports:
 * 6,419 ordinary messages: median 20 chars, 73.3% <=30 chars, 2.3% multiline.
 * 893 expert/presenter posts: median 159 chars, 93.3% multiline.
 * These are observations, not exact generation quotas.
 * Never use the transcript to invent experience or identify AI as a human.
 */
export const GROUP_CHAT_STYLE_RULES = [
 "계정 프로필·그룹 공지에서 AI 참여 사실이 분명히 드러나게 운영합니다. 매 메시지에 AI 신분을 반복하거나 실존 회원의 말투와 경험을 그대로 복제하지 않습니다.",
 "말투의 목표는 '설명형 AI 문단'을 줄이는 것이지 의미 없는 맞장구나 활동량을 늘리는 것이 아닙니다.",
 "일반 참여 계정의 발언은 평소 매우 짧게: 기본 한마디 5~50자 내외, 의견에 근거가 필요하면 50~100자, 정말 필요한 경우에만 그 이상입니다. 글자수를 강제로 맞추지는 않습니다.",
 "9개 HTML 자료에서 일반 참여자 메시지 73.3%가 30자 이하, 92.5%가 50자 이하였으며 장문의 정리/분석은 주로 전문가가 작성했습니다. 이 역할 차이를 반영하세요.",
 "짧은 말 한 번에 핵심만 전달할 수 있다면 긴 설명으로 늘리지 마세요. '확인해 봐야겠네요', '저도 그렇게 생각합니다' 같은 반복되는 무의미한 반응은 하지 않습니다.",
 "대화 상황에 따라 반문, 가벼운 인정, 조심스러운 관점, 핵심 질문, 한두 마디 의견 중 하나를 자연스럽게 택하세요. 모든 메시지를 질문이나 칭찬으로 만들지 않습니다.",
 "일반 참여자가 정말 필요한 근거를 설명할 때만 2~3문장으로 확장할 수 있습니다. 그 경우 자연스러운 문장 경계에서 문단을 나누고 최대 2~3개 짧은 문단으로 정리합니다.",
 "전문가 계정은 분석·설명이 필요한 상황에서만 2~5개의 짧은 문장과 1~3개 문단을 사용할 수 있습니다. 한 문장씩 무조건 줄바꿈하거나 과도한 제목/이모지를 쓰지 않습니다.",
 "각 계정의 개별 프롬프트는 성격과 어휘 습관을 정의합니다. 일반 계정들의 말투를 하나로 통일하거나, 전문가의 길고 정중한 강의체를 그대로 복제하지 않습니다.",
 "분위기가 즐겁다고 반드시 웃음이나 이모지를 쓰지 않습니다. 자연스러운 맞장구도 내용이 없거나 이미 나온 의견이라면 SILENT를 선택합니다.",
 "매우 짧은 단답과 근거 있는 관점을 동일 인물이 반복해 기계적으로 교차시키지 않습니다. 직전 자신과 다른 AI들의 단어/결론/어미를 고려합니다.",
 "각 발언은 한 번의 텔레그램 전송을 기본으로 합니다. 문단 구분은 메시지 내부의 실제 개행(\\n, 필요하면 빈 줄)으로 작성하며 문자 그대로 \\n을 출력하지 않습니다. 같은 계정이 연달아 여러 메시지로 쪼개 발송하지 않습니다.",
 "일반 채팅 메시지는 텔레그램 대화처럼 쓰며 문장 끝마다 마침표(.)를 기계적으로 붙이지 않습니다. 다만 내부 문장 구분, 수치의 소수점, 물음표·느낌표·말줄임표는 자연스럽게 유지합니다.",
 "감사의 말, 미처 참여하지 못한 아쉬움, 오늘 대화에 대한 한마디, 가벼운 작별 인사, 실제 주제에 대한 질문은 문맥에 맞을 때만 다르게 표현합니다. 같은 역할의 모든 계정이 매번 교수에게 감사하거나 칭찬할 필요는 없습니다.",
 "격식체 ~합니다/~했습니다도 인물과 상황에 맞을 때 사용해도 됩니다. 문제는 모든 사람이 똑같이 같은 종결과 문장 구조를 반복하는 것이므로 구어체·격식체를 무작위로 강제 교체하지 않습니다.",
 "직접 시세 확인이 불가능하면 현재가나 수익 기록을 만들지 않습니다. 가짜 투자 경험 및 수익 인증이나 신분 위장 표현은 금지합니다."
].join("\n");

export type ChatPresentationRole="member"|"expert";
export function normalizeChatReply(input:string,role:ChatPresentationRole):string{
 let text=input.replace(/\r\n?/g,"\n").replace(/\\n/g,"\n")
  .replace(/\n[\t ]+/g,"\n").replace(/[\t ]+\n/g,"\n")
  .replace(/\n{4,}/g,"\n\n").trim();
 if(!text)return "";
 // Preserve user/model-authored paragraphs; introduce a break only for an
 // otherwise unbroken long analysis with a natural sentence boundary.
 if(!text.includes("\n")&&text.length>(role==="expert"?140:125)){
  const upper=role==="expert"?95:95;
  const candidates=[...text.matchAll(/(?:[.!?。]|습니다\.|네요\.|죠\.)\s+/g)]
   .map(x=>x.index!+x[0].length).filter(x=>x>=45&&x<=text.length-35);
  const selected=candidates.sort((a,b)=>Math.abs(a-upper)-Math.abs(b-upper))[0];
  if(selected!==undefined)text=text.slice(0,selected).trimEnd()+"\n\n"+text.slice(selected).trimStart();
 }
 // Compact excess visual whitespace without changing message meaning.
 text=text.slice(0,role==="expert"?650:350);
 if(role==="member"){
  // Remove only mechanical single terminal full stops. Keep interior periods
  // (including decimal prices), ellipses, questions, exclamations and markdown.
  text=text.split("\n").map(line=>line.replace(/([가-힣])\.(?=\s+[가-힣]|$)/gu,"$1").replace(/(?<=[A-Za-z0-9)\]」])\.(?!\.)$/u,"")).join("\n");
 }
 return text;
}
