import type {ChatMoment} from "./conversation-moment";
import type {DialogueKind} from "./telegram-dialogue-engine";

/**
 * Social replies are legitimate communication, not low-information failures.
 * A real greeting/signoff is a possible prompt for ONE contextual reply,
 * not permission to manufacture a crowd or endlessly extend the conversation.
 */
export function shouldConsiderSocialReply(args:{
 sensitivityLevel:number;followUp:boolean;moment:ChatMoment;kind:DialogueKind;message:string
}):boolean{
 if(args.followUp||args.sensitivityLevel>3)return false;
 const message=args.message.trim();
 if(message.length<8||message.length>1200)return false;
 return args.moment==="FAREWELL"||args.moment==="APPRECIATION"||
  args.moment==="CASUAL"||args.kind==="social";
}
export function shouldReconsiderSocialSilence(args:{
 sensitivityLevel:number;followUp:boolean;isSocial:boolean;decision:unknown;turnCount:number
}):boolean{
 return args.isSocial&&!args.followUp&&args.sensitivityLevel<=3&&args.turnCount===0&&
  (args.decision==="silent"||args.decision==="reply"||args.decision===undefined);
}
export const SOCIAL_DECISION_RULES=[
 "적극 반응 모드에서는 유용한 발언을 정보 분석으로만 정의하지 않습니다. 전문가의 실제 마무리 인사나 안부에 대한 짧고 따뜻한 인사도 대화상 가치가 있습니다.",
 "새로운 시황 분석·투자 수익·허위 개인 경험이 없어도, 인사에 직접 반응하는 자연스러운 짧은 말이 가능합니다.",
 "사람들이 이미 인사를 충분히 나누고 있다면 끼어들지 않습니다. AI가 같은 인사를 여러 개 만들어 사람들처럼 보이게 하지 않습니다.",
 "사교적 인사에 답할 때도 중앙 디렉터는 한 계정만 선택합니다. 다음 AI 발언을 유도하는 질문으로 만들지 않고 대화가 자연스럽게 끝나도록 합니다.",
 "인사 반응은 각 계정의 성격과 말투를 적용합니다. 모두 정중한 찬양이나 같은 표현을 반복하지 않습니다."
].join("\n");
