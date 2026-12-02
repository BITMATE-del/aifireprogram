/**
 * Select the conversational relationship for one follow-up turn. The model
 * may reply to either the presenter or the latest AI's concrete observation.
 * AI participation remains disclosed through account/group UI.
 */
export const FOLLOWUP_RELATIONS=[
 "SOURCE_REPLY","PEER_ACK","PEER_QUESTION","PEER_ANSWER","PEER_DIFFERENT_VIEW"
] as const;
export type FollowupRelation=typeof FOLLOWUP_RELATIONS[number];
export const FOLLOWUP_RELATION_GUIDANCE=[
 "SOURCE_REPLY: 전문가의 원문 중 아직 언급되지 않은 한 부분에 자기 관점으로 짧게 반응합니다.",
 "PEER_ACK: 직전 참여자의 의견 중 구체적인 한 부분에 짧게 공감하거나 자신의 이해를 덧붙입니다. 이유 없는 '맞아요'만 쓰지 않습니다.",
 "PEER_QUESTION: 직전 참여자가 실제로 말한 내용에 관해 자연스러운 짧은 질문 하나를 합니다. 질문이 필요 없으면 선택하지 않습니다.",
 "PEER_ANSWER: 직전 참여자가 묻고 답을 기다리고 있을 때, 실제로 알고 있는 범위에서 짧게 대답합니다. 알 수 없다면 추측하지 않습니다.",
 "PEER_DIFFERENT_VIEW: 직전 참여자의 관점에 근거 있는 작은 차이를 제시합니다. 억지 논쟁은 하지 않습니다."
].join("\n");
export function isFollowupRelation(value:unknown):value is FollowupRelation{
 return typeof value==="string"&&(FOLLOWUP_RELATIONS as readonly string[]).includes(value);
}
export function followupIsSubstantive(text:string,relation:FollowupRelation):boolean{
 const t=text.replace(/\s+/g," ").trim();
 if(!t||t.length>350)return false;
 // Brief agreement or thanks are legitimate Telegram turns when contextual;
 // final validation checks the actual source, recent repeats and safety.
 if(/^(?:ㅎㅎ+|ㅋㅋ+|ㅠㅠ+|ㅜㅜ+)[.!~ ]*$/.test(t))return false;
 if(relation==="PEER_QUESTION"&&!/[?？]|(?:까요|나요|습니까|어떤|왜 |어떻게)/.test(t))return false;
 return true;
}
