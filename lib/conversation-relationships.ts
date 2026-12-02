import type {FollowupRelation} from "./followup-dialogue";
export type RelationshipState="NO_PEER"|"OPEN_QUESTION"|"OPEN_OPINION"|"CLOSING"|"PEER_GAP";
export type RelationshipPlan={
 state:RelationshipState;preferred:FollowupRelation|null;
 allowed:FollowupRelation[];reason:string;
};
export function analyzeRelationship(input:{
 previousText?:string;followUp:boolean;history?:{speaker:string;text:string}[];
}):RelationshipPlan{
 if(!input.followUp||!input.previousText?.trim())
  return {state:"NO_PEER",preferred:null,allowed:["SOURCE_REPLY"],reason:"이전 참여자 발언이 없으므로 원문 반응만 검토"};
 const previous=input.previousText.trim();
 const farewell=/(?:내일 봬|내일 뵙|좋은 밤|수고하셨어|마무리할게|다음에 이야기)/.test(previous);
 if(farewell)return {state:"CLOSING",preferred:null,allowed:[],reason:"직전 참여자의 작별 인사로 자연스럽게 대화 종료"};
 const hasQuestion=/[?？]|(?:인가요|나요|까요|어떤가요|궁금해요|알 수 있을까요)/.test(previous);
 if(hasQuestion)
  return {state:"OPEN_QUESTION",preferred:"PEER_ANSWER",
   allowed:["PEER_ANSWER","PEER_ACK","SOURCE_REPLY"],
   reason:"직전 AI 계정이 묻고 있습니다. 답변할 근거가 있다면 그 질문에 먼저 짧게 답하고, 근거가 없으면 관망"};
 const substantial=previous.replace(/\s+/g,"").length>=8;
 return substantial?
 {state:"OPEN_OPINION",preferred:"PEER_ACK",
  allowed:["PEER_ACK","PEER_QUESTION","PEER_DIFFERENT_VIEW","SOURCE_REPLY"],
  reason:"직전 AI의 구체적인 의견을 읽고 실제 연결되는 호응·질문·의견 차이를 우선 검토"}:
 {state:"PEER_GAP",preferred:null,allowed:["SOURCE_REPLY"],
  reason:"직전 메시지가 너무 짧아 억지 후속 연결을 피함"};
}
export function relationshipInstructions(plan:RelationshipPlan):string{
 return [
  "대화 관계 추적: "+plan.state+". "+plan.reason,
  "후속 관계 후보: "+plan.allowed.join(", ")+". 선호 관계: "+(plan.preferred||"없음")+".",
  "관계 선택은 이전 발언을 실제로 읽고 해야 합니다. 정해진 턴 수를 채우기 위한 질문·동의는 금지합니다.",
  "PEER_ANSWER는 앞선 AI가 실제 질문했을 때만 선택하고, 근거 없이 실시간 시세·투자 경험을 꾸미지 않습니다.",
  "새 사람 메시지가 오면 이전 AI 관계보다 먼저 처리하고 자동 예약은 취소합니다."
 ].join("\n");
}
