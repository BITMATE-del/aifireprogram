/**
 * Peer follow-up scoring intentionally differs from new-topic analysis.
 * A specific acknowledgement or fair question is valuable without novel
 * market facts. Silence, repetition, and unsupported claims remain valid.
 */
export function peerSensitivityThreshold(level:number,initialThreshold:number):number{
 // More permissive only at sensitive settings; never negate an operator's
 // configured conservative levels, and never drop below 10.
 if(level<=2)return Math.max(10,initialThreshold-9);
 if(level===3)return Math.max(15,initialThreshold-7);
 if(level===4)return Math.max(25,initialThreshold-4);
 // Contextual dialogue is useful even without novel financial information.
 if(level<=7)return Math.max(25,initialThreshold-6);
 return initialThreshold;
}
export function shouldReconsiderPeerSilence(input:{
 followUp:boolean;allowFollowups:boolean;conversationStep:number;maxReplies:number;
 sensitivityLevel:number;lastAiText:string;decision:unknown;turnCount:number;
}):boolean{
 return input.followUp&&input.allowFollowups&&input.conversationStep>=2
  &&input.conversationStep<=input.maxReplies
  &&input.sensitivityLevel<=7&&input.lastAiText.trim().length>=2
  &&input.turnCount===0&&(input.decision==="silent"||input.decision==="reply"||input.decision===undefined);
}
export const PEER_DIALOGUE_RULES=[
 "후속 대화는 전문가에게 새로운 분석을 발표하는 경쟁이 아닙니다. 이전 AI의 구체적인 한 가지 생각에 대한 호응·보완·되물음이 답변 자체가 될 수 있습니다.",
 "원문에 이미 답이 있더라도 이전 참여자 발언에 유의미한 맥락이 남아 있으면 두 번째 참여자가 반응할 수 있습니다.",
 "실제로 내용 있는 호응은 새 시세나 뉴스가 없어도 충분합니다. 같은 내용을 다시 요약하거나 빈 인사만 반복하면 침묵합니다.",
 "첫 번째 AI와 다른 인물이므로 기존 개별 페르소나의 어휘·관점·말끝을 유지합니다.",
 "두 번째부터 네 번째 AI 발언까지는 실제 앞선 의견에 이어갈 구체적 이유가 있는지 각각 판단합니다. 최대 턴 수를 넘지 않고 새 사람 메시지가 오면 즉시 후속을 중지합니다."
].join("\n");
