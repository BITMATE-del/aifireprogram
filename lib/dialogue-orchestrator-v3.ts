/**
 * Dialogue Orchestrator v3, additive policy above the existing master,
 * persona, sensitivity, pacing and 9-export conversation engine.
 * Eight new presenter/channel exports inform continuity only, not member
 * impersonation or invented multi-party activity.
 */
import type {DialogueAnalysis} from "./telegram-dialogue-engine";
import type {FlowPlan} from "./conversation-flow-planner";
import type {ConversationSettings} from "./conversation-settings";
export type ConversationPriority="HUMAN_FIRST"|"QUESTION_FIRST"|"TOPIC_FOLLOWUP"|"LISTEN";
export type DialogueDirective={
 priority:ConversationPriority;
 phase:FlowPlan["phase"];
 preferredTarget:FlowPlan["target"];
 replyStyle:"LISTENER_SHORT"|"FACTUAL_ANSWER"|"CAUTIOUS_RISK"|"EXPERT_ONLY";
 allowedRelations:ReadonlyArray<"SOURCE_REPLY"|"PEER_ACK"|"PEER_QUESTION"|"PEER_ANSWER"|"PEER_DIFFERENT_VIEW">;
 reason:string;
};
export function assembleDialogueDirective(
 analysis:DialogueAnalysis,flow:FlowPlan,settings:ConversationSettings,isFollowup:boolean
):DialogueDirective{
 const base={phase:flow.phase,preferredTarget:flow.target};
 if(flow.phase==="CLOSE")return {...base,priority:"LISTEN",replyStyle:"LISTENER_SHORT",
  allowedRelations:[],reason:"분명한 종료 신호가 있습니다. 새로운 질문이 없다면 대화를 억지로 연장하지 않습니다."};
 if(analysis.kind==="risk")return {...base,priority:"HUMAN_FIRST",replyStyle:"CAUTIOUS_RISK",
  allowedRelations:["SOURCE_REPLY"] as const,reason:"위험한 금융 발언에는 근거 없는 동조와 성과 암시를 금지합니다."};
 if(isFollowup&&settings.allowFollowups)return {...base,priority:"TOPIC_FOLLOWUP",replyStyle:"LISTENER_SHORT",
  allowedRelations:["SOURCE_REPLY","PEER_ACK","PEER_QUESTION","PEER_ANSWER","PEER_DIFFERENT_VIEW"] as const,
  reason:"앞선 참여자가 실제로 한 말에서 이어갈 구체적 연결점을 찾습니다. 뉴스/분석을 새로 제공하지 않아도 자연스러운 호응이나 되묻기는 가치가 있습니다. 근거 없는 맞장구는 제외합니다."};
 if(analysis.hasUnansweredQuestion)return {...base,priority:"QUESTION_FIRST",replyStyle:"FACTUAL_ANSWER",
  allowedRelations:["SOURCE_REPLY","PEER_QUESTION"] as const,
  reason:"미해결 질문부터 살펴보고, 이미 답했다면 재답변하지 않습니다."};
 if(analysis.memberConversationActive&&!isFollowup)return {...base,priority:"HUMAN_FIRST",replyStyle:"LISTENER_SHORT",
  allowedRelations:["SOURCE_REPLY"] as const,reason:"실제 회원 간 진행 중인 대화의 주도권을 존중합니다."};
 return {...base,priority:"HUMAN_FIRST",replyStyle:"LISTENER_SHORT",
  allowedRelations:["SOURCE_REPLY"] as const,reason:"발제를 들은 참여자 관점에서 짧고 실제 맥락에 맞는 반응만 고려합니다."};
}
export function directivePrompt(d:DialogueDirective):string{
 return [
  "통합 대화 디렉터 v3. 기존 저장된 마스터·개별 성격 설정을 덮어쓰지 않습니다.",
  "우선순위: 실제 회원의 새 발언 > 질문/위험 정보 처리 > 맥락 있는 후속 의견 > 불필요한 AI 대화 종료.",
  `판단 우선순위: ${d.priority}, 흐름 단계: ${d.phase}, 참조: ${d.preferredTarget}, 문체: ${d.replyStyle}.`,
  `허용 후속 관계: ${d.allowedRelations.length?d.allowedRelations.join(", "):"없음"}.`,
  d.reason,
  "최대 반응 수는 그룹별 설정을 넘지 않습니다. 최소 참여 목표를 채우려고 글을 만들지 않습니다.",
  "일반 참여자는 전문가의 발제를 듣고 반응하는 역할입니다. 전문 지식을 전달하는 다른 강연자로 바뀌지 않습니다.",
  "관계성 있는 맞장구는 구체적인 앞선 발언의 논점을 받아야 하며, 동의만 반복하거나 근거 없는 찬양을 하지 않습니다.",
  "일상의 메시지에서 AI라는 표현을 습관적으로 반복하지 않되, 그룹에서 AI 참여 사실을 명확히 표시합니다.",
  "실제 사람인 척 꾸민 경력·주식 보유·실현 수익을 말하지 않습니다. 허위 데이터와 확정적 수익 약속을 만들지 않습니다."
 ].join("\n");
}
