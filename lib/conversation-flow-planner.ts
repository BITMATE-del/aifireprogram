/**
 * Incremental flow planning for Telegram conversation director.
 * The eight newly uploaded '(1)' / '(3)' exports are channel-like:
 * 6,987 textual posts, all under a single presenter byline; 321 Telegram
 * reply references and 1,766 short (<2m) consecutive presenter pairs.
 * Therefore they are evidence for *presenter continuity*, NOT examples of
 * several independent group members chatting. Preserve the older nine-export
 * multi-speaker baseline separately.
 */
export const PRESENTER_CONTINUITY_BASELINE=Object.freeze({
 files:8,textMessages:6987,replyReferences:321,
 withinTwoMinutes:1766,distinctVisibleAuthors:1
});
export type FlowPhase="OPEN"|"DEVELOP"|"REVISIT"|"SHIFT"|"CLOSE";
export type FlowTarget="ROOT_MESSAGE"|"LATEST_PARTICIPANT"|"LISTEN";
export type FlowPlan={
 phase:FlowPhase;target:FlowTarget;responseGoal:string;
 samePresenterSequence:boolean;hasHumanQuestion:boolean;
 previousAiTurn:boolean;shouldAvoidArtificialContinuation:boolean;
};
const headline=/((?:삼성전자|SK하이닉스|현대모비스|반도체|금리|환율|코스피|코스닥|AI|원유|유가|대출|배당|매도|매수|손절|익절|수급|거래량))/gi;
const closePattern=/(?:^|[.!?。]\s*)(?:오늘(?:의\s*(?:분석|교육|방송|대화))?은?\s*(?:여기서\s*)?(?:마무리|끝내)|이상으로\s*(?:마치|종료)|모두\s*수고하셨습니다|다음\s*(?:시간|주|거래일)에\s*뵙겠습니다|좋은\s*주말\s*보내세요)/;
const questionPattern=/[?？]|(?:어떻게|무엇|어느 쪽|궁금|알려주|보시나요|될까요)/;
function terms(t:string){return [...new Set((t.match(headline)||[]).map(x=>x.toLowerCase()))];}
export function planConversationFlow(args:{
 root:string;history:{speaker:string;text:string}[];
 lastAiTurn?:{speakerAccountId?:string;text:string}|null;
 followUp:boolean;
}):FlowPlan{
 const history=args.history.filter(x=>x&&typeof x.text==="string"&&x.text.trim()).slice(-12);

 const tail=history.slice(-4);
 const rootTerms=terms(args.root);
 const overlap=tail.some(x=>terms(x.text).some(t=>rootTerms.includes(t)));
 const samePresenterSequence=tail.length>=2&&tail.every(x=>x.speaker===tail[0].speaker);
 const humanQuestion=questionPattern.test(args.root);
 const previousAiTurn=!!args.lastAiTurn?.text?.trim();
 const closing=closePattern.test(args.root.trim().slice(-180));
 const phase:FlowPhase=closing?"CLOSE":args.followUp&&previousAiTurn?"DEVELOP":overlap?"REVISIT":
  rootTerms.length&&tail.length?"SHIFT":"OPEN";
 const target:FlowTarget=closing?"LISTEN":args.followUp&&previousAiTurn?"LATEST_PARTICIPANT":"ROOT_MESSAGE";
 const responseGoal=phase==="CLOSE"?"대화를 더 이어야 할 이유가 없다면 종료":
  target==="LATEST_PARTICIPANT"?"이전 참여자의 한 가지 구체적 의견을 받아 호응·질문·관점 차이 중 적절한 것을 판단":
  phase==="REVISIT"?"같은 종목/이슈의 새 변화가 실제로 있는지 확인하고 기존 견해를 재진술하지 않음":
  phase==="SHIFT"?"화제가 달라졌으므로 과거 이야기로 끌고 가지 않고 최신 발언에 반응":
  "원문을 듣는 참여자 관점에서 짧게 반응할지 판단";
 return {phase,target,responseGoal,samePresenterSequence,hasHumanQuestion:humanQuestion,
  previousAiTurn,shouldAvoidArtificialContinuation:closing||samePresenterSequence&&!humanQuestion&&!args.followUp};
}
export function flowInstructions(plan:FlowPlan):string{
 return [
  "대화 흐름은 OPEN→DEVELOP→REVISIT/SHIFT→CLOSE로 다루되, 각 단계를 채우기 위해 메시지를 만들지는 않습니다.",
  "현재 단계: "+plan.phase+". 우선 참조: "+plan.target+". 판단 목표: "+plan.responseGoal+".",
  "발제자의 짧은 연속 게시글들은 하나의 이어지는 설명일 수 있습니다. 글마다 AI 반응을 새로 시작하지 마세요.",
  "직전 AI 참여자가 발언했다면 다음 AI는 원문뿐 아니라 직전 발언도 읽고, 실제 관련이 있는 경우에만 구체적 호응·되묻기·다른 관점을 선택합니다.",
  "참여가 부족하다는 이유만으로 대화를 조작해 이어가거나 가짜 사람/투자 경험을 만들지 않습니다. AI 참여는 명확히 식별 가능하게 운영합니다.",
  "사람의 새 질문·주제 전환은 기존 AI 후속보다 우선하고, 필요하면 대화를 즉시 닫습니다.",
  plan.samePresenterSequence?"동일 발제자의 연속 글이 관찰됩니다. 각 글을 독립적인 여러 회원의 대화로 잘못 해석하지 마세요.":"",
  plan.shouldAvoidArtificialContinuation?"자연스러운 종료 또는 관망을 우선 검토하세요.":""
 ].filter(Boolean).join("\n");
}
