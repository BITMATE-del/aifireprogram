/**
 * Diagnostic learning (not weight training). This never writes to discussion
 * prompts, conversation settings, group queues, licenses or AI accounts.
 * Findings are based only on real aggregate session/decision/delivery metrics.
 */
export type PeriodStats={
 periodDays:number;
 totalSessions:number;completedSessions:number;cancelledSessions:number;
 oneTurnSessions:number;threePlusSessions:number;fourPlusSessions:number;
 zeroTurnSessions:number;
 totalDecisions:number;silentDecisions:number;exchanges:number;
 delivered:number;failed:number;pending:number;
 directorSilent:number;qualityRejected:number;eligibleMissing:number;
 errorDecisions:number;
};
export type ImprovementFinding={
 id:string;severity:"high"|"medium"|"low";title:string;
 evidence:string;recommendation:string;requiresApproval:true;
};
export type LearningReport={
 generatedAt:string;periodDays:number;groupId:string;
 stats:PeriodStats;previous:PeriodStats|null;
 findings:ImprovementFinding[];changes:string[];
 sampling:"operational_aggregate";automaticChanges:false;
};
export function rate(n:number,d:number):number{
 return d>0?Math.round(n/d*1000)/10:0;
}
export function buildImprovementFindings(s:PeriodStats):ImprovementFinding[]{
 const out:ImprovementFinding[]=[];
 const add=(id:string,severity:ImprovementFinding["severity"],title:string,evidence:string,recommendation:string)=>{
  out.push({id,severity,title,evidence,recommendation,requiresApproval:true});
 };
 if(s.totalSessions<5){
  add("INSUFFICIENT_SAMPLE","low","검증할 대화 표본이 부족합니다",
   "최근 "+s.periodDays+"일에 관찰된 세션 "+s.totalSessions+"개",
   "실제 그룹에 다양한 유형의 발제와 일상 메시지가 쌓인 뒤 같은 지표로 다시 비교합니다. 데이터 부족은 오류라고 단정하지 않습니다");
 }
 if(s.totalSessions>=5&&rate(s.oneTurnSessions,s.totalSessions)>=45){
  add("EARLY_STOP","high","첫 발언 뒤 종료되는 비율이 높습니다",
   "전체 "+s.totalSessions+"세션 중 1턴 "+s.oneTurnSessions+"세션 ("+rate(s.oneTurnSessions,s.totalSessions)+"%)",
   "기존의 END 판단, 후속 계정 후보, ACK 대기 및 마지막 의견과의 관계를 순서대로 재현하고 보수적인 종료 조건을 좁혀 테스트합니다");
 }
 if(s.totalSessions>=5&&rate(s.threePlusSessions,s.totalSessions)<20){
  add("LOW_MULTITURN","medium","3턴 이상 자연스러운 대화 발생률이 낮습니다",
   "전체 "+s.totalSessions+"세션 중 3턴 이상 "+s.threePlusSessions+"세션 ("+rate(s.threePlusSessions,s.totalSessions)+"%)",
   "설정된 최대 턴과 실제 전송 결과를 비교하고 뉴스·축하·질문별 후속 관계 평가의 차이를 테스트합니다. 무의미한 발언을 강제로 만들지는 않습니다");
 }
 if(s.directorSilent>=3){
  add("REPEATED_SILENCE","high","중앙 디렉터의 침묵 판정이 반복됩니다",
   "최근 기록에 침묵 판정 "+s.directorSilent+"건",
   "어떤 메시지 유형에서 침묵했는지 실제 원문과 함께 확인하고, 동일 입력에 대해 Sol 판단을 여러 번 재현해 원인을 분류합니다");
 }
 if(s.qualityRejected>=3){
  add("QUALITY_FILTER","high","대화 품질 검사에서 반복적으로 발언이 제외됩니다",
   "검수 제외 원인 "+s.qualityRejected+"건",
   "검수 기준과 실제 거절 문장을 비교해 정상적인 구어체까지 차단하는 조건을 찾고, 수정 전후를 회귀 테스트합니다");
 }
 if(s.eligibleMissing>=2){
  add("SPEAKER_WAIT","medium","참여 가능한 계정 부족으로 후속이 끊깁니다",
   "계정 후보 부족 관련 상태 "+s.eligibleMissing+"건",
   "계정 온라인 상태와 휴식 간격, 후보 중복 제거, 재시도 시점을 비교합니다");
 }
 if(s.failed>=2||s.errorDecisions>=2){
  add("DELIVERY_FAILURE","high","전송 실패 또는 대화 생성 오류가 누적됩니다",
   "전송 실패 "+s.failed+"건, 생성 오류 "+s.errorDecisions+"건",
   "OpenAI 모델 오류, Telegram API 반환 코드, 계정별 권한, 큐 재시도를 분리 점검합니다");
 }
 if(s.cancelledSessions>=3){
  add("CANCELLED","medium","새 사람 발언으로 취소된 세션이 많습니다",
   "취소된 세션 "+s.cancelledSessions+"건",
   "사람 우선 원칙은 유지하되 관찰 시간과 발언 예약 간격이 실제 그룹 메시지 빈도에 맞는지 비교합니다");
 }
 if(!out.some(x=>x.severity==="high")){
  add("QUALITY_REVIEW","low","실제 발언 품질 표본 평가를 권장합니다",
   "운영 통계는 문장의 자연스러움을 직접 판별하지 못합니다",
   "실제 대화 원문을 AI 계정 표시와 함께 살펴보고 말투 다양성, 맥락 연결, 답변 정확도를 표본 평가합니다");
 }
 return out;
}
export function compareStats(current:PeriodStats,previous:PeriodStats|null):string[]{
 if(!previous||!previous.totalSessions)return ["첫 기준 보고서입니다. 다음 탐색부터 같은 기간의 이전 기록과 비교합니다"];
 const metrics=[
  ["1턴 종료 비율",rate(current.oneTurnSessions,current.totalSessions),rate(previous.oneTurnSessions,previous.totalSessions),false],
  ["3턴 이상 대화 비율",rate(current.threePlusSessions,current.totalSessions),rate(previous.threePlusSessions,previous.totalSessions),true],
  ["전송 실패 건수",current.failed,previous.failed,false]
 ] as const;
 return metrics.map(([name,a,b,positive])=>{
  const diff=Math.round((a-b)*10)/10;
  if(diff===0)return name+" 이전과 동일 ("+a+(name.includes("비율")?"%":"건")+")";
  const better=positive?diff>0:diff<0;
  return name+" "+(diff>0?"+":"")+diff+(name.includes("비율")?"%p":"건")+(better?" 개선":" 악화")+" (현재 "+a+")";
 });
}
export function createReport(groupId:string,s:PeriodStats,previous:PeriodStats|null,at:string=new Date().toISOString()):LearningReport{
 return {groupId,generatedAt:at,periodDays:s.periodDays,stats:s,previous,findings:buildImprovementFindings(s),
  changes:compareStats(s,previous),sampling:"operational_aggregate",automaticChanges:false};
}
