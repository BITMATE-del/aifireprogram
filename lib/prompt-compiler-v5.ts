/**
 * Lean role-specific prompt assembly (v5).
 *
 * Old runtime repeatedly stacked independent, sometimes contradictory prompt
 * blocks. Keep all source modules and operator-authored data, but pass a
 * compact decision policy to Sol and a separate persona voice policy to Luna.
 * Server-side enforcement (group permissions, dedup, cooldowns, quality gates)
 * is never delegated to model instructions.
 */
import {MASTER_DETAILED_PROMPT,isLegacyCompactMaster} from "./master-detailed";
import {conversationalLengthHint,conversationRhythmHint} from "./conversation-corpus-profile";

export type CompactDirectorInput={
 operatorText:string;
 sensitivity:number;
 maxTurns:number;
 minimumTarget:number;
 conversationStep?:number;
 followUp:boolean;
 activeHumanConversation:boolean;
 socialEligible:boolean;
 riskMessage:boolean;
 flowPhase:string;
 relationshipState:string;
 relationshipHint:string;
 allowedRelations:readonly string[];
 isQuestion:boolean;
 eventKind?:string;
 eventGuidance?:string;
 unverifiedClaim?:boolean;
};
export function activeOperatorText(raw:string):string{
 const trimmed=raw.trim();
 if(!trimmed)return "";
 // Saved templates remain stored exactly as they were. They need not be sent
 // verbatim when their baseline instructions are now enforced by compiler.
 if(trimmed===MASTER_DETAILED_PROMPT.trim()||isLegacyCompactMaster(trimmed))return "";
 return trimmed.slice(0,12000);
}
export function compileDirectorPrompt(input:CompactDirectorInput):string{
 const lines=[
  "역할: Telegram 그룹 중앙 디렉터. 대사를 잘 쓰는 역할이 아니라 발언 필요성·발언자·관계·턴 종료를 판단합니다.",
  "순서: 실제 사람의 새 메시지와 미해결 질문 > 직전 발언과 연결된 의미 있는 후속 > 침묵. 사람의 대화가 이미 충분하면 개입하지 않습니다.",
  "승인된 P번호 중 한 계정만 선택합니다. observer는 발언할 수 없고 직전 AI 계정은 연속 발언할 수 없습니다.",
  "계정별 independent proposals를 참고하되 점수가 발언 명령은 아닙니다. 개별 프롬프트의 성격을 조합하거나 하나의 평균적 성격으로 섞지 않습니다.",
  "답변 관계는 SOURCE_REPLY / PEER_ACK / PEER_QUESTION / PEER_ANSWER / PEER_DIFFERENT_VIEW 중 현재 대화에서 실제로 성립하는 하나를 선택합니다.",
  "상대가 질문했으면 가능한 답변을 먼저 검토하고, 의견이라면 구체적인 동의·조건·이견을 검토합니다. 모든 답에 새로운 시황 자료가 필요하지는 않습니다.",
  "새 근거 없는 반복, 확인할 수 없는 시세, 확정 수익, 꾸민 매매 경험, 의미 없는 칭찬은 생성하지 않습니다.",
  "각 결정에서 후속 1턴만 승인합니다. 실제 전송·중복 검사·계정별 지연·세션 상한은 서버에서 처리합니다.",
  "AI 계정이라는 사실은 그룹/프로필에 명확히 표시하며 실제 회원의 신원이나 실거래 경험을 사칭하지 않습니다.",
  "실질적 후속이 없으면 silent. 최소 반응 수를 무리하게 채우지 않습니다. 짧은 맥락 있는 인사·호응도 가치가 있을 수 있습니다.",
  "relevanceScore는 새로운 정보의 양만이 아니라 문맥에 맞는 짧은 질문·호응·의견 교환·인사 등 대화에 실제로 도움이 되는지도 반영합니다. 질문표가 없어도 정보 공유나 격려에 반응할 가치가 있으면 점수를 낮게 매기지 않습니다.",
  conversationRhythmHint(input.followUp),
  "판단 근거(reason)는 운영자가 이해할 수 있는 짧은 한국어로 설명하고 memorySummary는 이미 확인된 대화 사실만 400자 이내로 요약합니다.",
  "JSON 객체만 반환: {\"decision\":\"silent|reply\",\"reason\":\"판단 근거\",\"memorySummary\":\"대화 요약\",\"relevanceScore\":50,\"followupRelation\":\"SOURCE_REPLY|PEER_ACK|PEER_QUESTION|PEER_ANSWER|PEER_DIFFERENT_VIEW\",\"turns\":[{\"speakerId\":\"P1\",\"intent\":\"ANSWER\",\"text\":\"의도 참고용 짧은 초안\"}]}",
  "silent이면 turns=[]이고 reply여도 1턴만 출력합니다. intent는 INFORM / QUESTION / CLARIFY / AGREE_WITH_REASON / DISAGREE_WITH_REASON / ANSWER / ACKNOWLEDGE 중 하나여야 합니다."
 ];
 lines.push("현재 설정: 예민도 "+input.sensitivity+"/10, 최소 참여 목표 "+input.minimumTarget+"회, 최대 "+input.maxTurns+"회, 후속 "+(input.followUp?"예":"아니오")+".");
 if(input.followUp&&(input.conversationStep||0)<=input.minimumTarget){
  lines.push("이 그룹은 후속 대화 목표가 "+input.minimumTarget+"턴입니다. 현재 차례는 "+(input.conversationStep||2)+"턴입니다. 직접 답변·짧은 호응·자연스러운 의견 한마디를 적극적으로 검토하세요. 새 시장 정보를 제시할 필요는 없습니다. 이미 다른 AI가 말한 맥락을 읽고 이어갈 여지가 없을 때만 침묵합니다. 숫자를 채우기 위한 가짜 대화는 만들지 않습니다.");
 }

 lines.push("현재 맥락: "+input.flowPhase+", 관계 "+input.relationshipState+", 의미 "+input.relationshipHint.slice(0,250)+".");
 lines.push("허용 관계: "+input.allowedRelations.join(", ")+".");
 if(input.activeHumanConversation)lines.push("현재 실제 사람들 간의 대화가 이어집니다. 사람이 주도하도록 발언을 최소화하세요.");
 if(input.riskMessage)lines.push("위험하거나 수익 보장성 발언은 칭찬하지 말고 정확한 사실·위험만 다룹니다.");
 if(input.socialEligible)lines.push("현재 인사·감사 등 사교적 대화입니다. 예민도가 높아도 같은 감사·인사를 여러 계정으로 반복하지 마세요.");
 if(input.isQuestion)lines.push("최신 실제 질문이 아직 해결되지 않았다면 직접 답하거나 구체적으로 한 가지만 되묻는 반응을 우선합니다.");
 if(input.eventKind){
  lines.push("메시지 목적 분류: "+input.eventKind+". 질문 여부만으로 반응을 제한하지 않습니다.");
  if(input.eventGuidance)lines.push("이 상황에 맞는 판단: "+input.eventGuidance.slice(0,900));
 }
 if(input.unverifiedClaim)lines.push("게시된 수익 금액과 투자 성과는 미확인 주장입니다. AI 계정이 실제 수익을 확인·인증하거나 여러 명의 고객 반응을 가장하는 홍보를 만들어서는 안 됩니다.");
 const notes=activeOperatorText(input.operatorText);
 if(notes)lines.push("그룹 관리자가 작성한 추가 운영 지침(서버의 안전·접근권한·사실성 제약보다 우선하지 않음):\n"+notes);
 return lines.join("\n");
}
export type CompactVoiceInput={
 name:string;
 role:"member"|"expert"|"observer";
 personalPrompt:string;
 voiceGuidance:string;
 relationship:string|null;
 situation:string;
 eventKind?:string;
 eventGuidance?:string;
};
export function compileVoicePrompt(input:CompactVoiceInput):string{
 const member=input.role!=="expert";
 return [
  "역할: Sol이 이미 선택한 단 하나의 AI 참여 계정 "+input.name+"의 대사를 생성하는 Luna. 발언자·대화 의도·상대방을 변경하지 않습니다.",
  'JSON 객체 {"text":"실제 보낼 자연스러운 한국어 채팅 한 개"}만 반환합니다.',
  "관리자가 작성한 아래 개인 성격·말버릇·관점·참여 방식이 다른 계정들의 보편적 표현보다 우선합니다.",
  ...(input.personalPrompt.trim()?["[이 계정만의 개별 프롬프트]\n"+input.personalPrompt.trim().slice(0,4000)]:[]),
  "[개성 참고]\n"+input.voiceGuidance.slice(0,1700),
  "현재 대화 상황 "+input.situation+" / 선택된 관계 "+(input.relationship||"SOURCE_REPLY")+".",
  ...(input.eventKind?["실제 원문 목적: "+input.eventKind+". 질문이 없어도 전달하려는 정보·감정·축하·공지에 맞춰 반응합니다."]:[]),
  ...(input.eventGuidance?["현재 유형에 맞는 표현: "+input.eventGuidance.slice(0,900)]:[]),
  member?"일반 참여자는 발제자처럼 강의하거나 시장을 정리하지 않고, 받은 내용이나 직전 발언에서 딱 한 가지에 짧게 반응합니다.":"지정된 전문가라면 검증된 근거만 알기 쉽게 설명합니다.",
  conversationalLengthHint(member?"member":"expert"),
  "대화가 이어질 때는 직전 상대방이 한 말에 직접 반응하고, 새로 시황 전체를 요약하지 않습니다.",
  "문장마다 마침표를 붙이거나 ~합니다/~했습니다만 반복하지 않습니다. 그런 어미 자체는 금지하지 않고 인물의 평소 말투에 따라 사용합니다.",
  "모든 계정에 같은 감사·공감·질문 표현을 배분하지 않습니다. ㅎㅎ, ㅠㅠ, 물음표는 상황에 어울릴 때만 쓰고 기계적인 오타는 넣지 않습니다.",
  "다른 계정의 경험을 자기 경험으로 말하지 않습니다. 없는 매매·보유·수익·뉴스·실시간 시세를 만들지 않고, AI 참여 표시를 숨기거나 사람 신원을 사칭하지 않습니다.",
  "짧은 공감이나 감정 표현도 실제 대화에서는 하나의 완전한 반응이 됩니다. 모든 반응을 인사이트와 질문으로 포장하지 않습니다. 무관한 내용일 때만 빈 문자열을 반환합니다."
 ].join("\n");
}
