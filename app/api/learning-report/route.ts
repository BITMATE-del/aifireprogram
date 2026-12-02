import {NextRequest,NextResponse} from "next/server";
import {licensedAccess} from "../../../lib/license-access";
import {tenantOwnerForChat} from "../../../lib/tenant-workspace";
import {autoDb} from "../../../lib/auto-conversation";
import {sameSiteRequest} from "../../../lib/request-origin";
import {safeChatId} from "../../../lib/group-bridge";
import {createReport,type PeriodStats,type LearningReport} from "../../../lib/learning-insights";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const respond=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Db=Awaited<ReturnType<typeof autoDb>>;
type MetricRow=Record<string,unknown>;
const num=(v:unknown)=>Math.max(0,Number(v)||0);
async function ensureReports(db:Db){
 await db.query(`CREATE TABLE IF NOT EXISTS moment_learning_reports(
  id bigserial PRIMARY KEY,license_id text NOT NULL,chat_id text NOT NULL,
  period_days integer NOT NULL,report jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
 )`);
 await db.query("CREATE INDEX IF NOT EXISTS moment_learning_reports_group_time ON moment_learning_reports(license_id,chat_id,id DESC)");
}
async function metrics(db:Db,chatId:string,days:number):Promise<PeriodStats>{
 const since=new Date(Date.now()-days*86400000);
 // Read only the aggregated operational outcomes, never scrape chat private content.
 const [sessions,decisions,delivery]=await Promise.all([
  db.query(`SELECT COUNT(*)::integer AS total,
   COUNT(*) FILTER(WHERE status='ended')::integer AS ended,
   COUNT(*) FILTER(WHERE status='cancelled')::integer AS cancelled,
   COUNT(*) FILTER(WHERE turn_count=0)::integer AS zero,
   COUNT(*) FILTER(WHERE turn_count=1)::integer AS one,
   COUNT(*) FILTER(WHERE turn_count>=3)::integer AS three,
   COUNT(*) FILTER(WHERE turn_count>=4)::integer AS four
   FROM moment_conversation_sessions WHERE chat_id=$1 AND created_at>=$2`,[chatId,since]),
  db.query(`SELECT COUNT(*)::integer AS total,
   COUNT(*) FILTER(WHERE decision='END' OR decision='SILENT')::integer AS silent,
   COUNT(*) FILTER(WHERE decision='EXCHANGE')::integer AS exchanges,
   COUNT(*) FILTER(WHERE (reason ILIKE '%DIRECTOR_SILENT%' OR reason ILIKE '%추가 발언 불필요%' OR reason ILIKE '%관망%'))::integer AS director_silent,
   COUNT(*) FILTER(WHERE (reason ILIKE '%LOW_DIALOGUE_QUALITY%' OR reason ILIKE '%DUPLICATE_TURNS%' OR reason ILIKE '%제외%' OR reason ILIKE '%품질%'))::integer AS quality_rejected,
   COUNT(*) FILTER(WHERE (reason ILIKE '%후속 참여자%' OR reason ILIKE '%계정 부족%' OR reason ILIKE '%후보 부족%'))::integer AS eligible_missing,
   COUNT(*) FILTER(WHERE (reason ILIKE '%대화 판단 실패%' OR reason ILIKE '%AI 응답 오류%' OR decision='ERROR'))::integer AS errors
   FROM moment_conversation_decisions WHERE chat_id=$1 AND created_at>=$2`,[chatId,since]),
  db.query(`SELECT COUNT(*) FILTER(WHERE status='sent')::integer AS delivered,
   COUNT(*) FILTER(WHERE status='failed')::integer AS failed,
   COUNT(*) FILTER(WHERE status IN ('pending','sending'))::integer AS pending
   FROM moment_group_outbox WHERE chat_id=$1 AND source_type='auto' AND created_at>=$2`,[chatId,since])
 ]);
 const s=(sessions.rows[0]||{}) as MetricRow,d=(decisions.rows[0]||{}) as MetricRow,o=(delivery.rows[0]||{}) as MetricRow;
 return {periodDays:days,totalSessions:num(s.total),completedSessions:num(s.ended),cancelledSessions:num(s.cancelled),
  oneTurnSessions:num(s.one),threePlusSessions:num(s.three),fourPlusSessions:num(s.four),zeroTurnSessions:num(s.zero),
  totalDecisions:num(d.total),silentDecisions:num(d.silent),exchanges:num(d.exchanges),
  delivered:num(o.delivered),failed:num(o.failed),pending:num(o.pending),
  directorSilent:num(d.director_silent),qualityRejected:num(d.quality_rejected),
  eligibleMissing:num(d.eligible_missing),errorDecisions:num(d.errors)};
}
export async function GET(req:NextRequest){
 const license=await licensedAccess(req);
 if(!license)return respond({error:"로그인 또는 라이선스 권한을 확인해 주세요"},403);
 const chatId=safeChatId(req.nextUrl.searchParams.get("chatId"));
 if(!chatId||await tenantOwnerForChat(chatId)!==license.id)return respond({error:"본인 그룹만 확인할 수 있습니다"},403);
 const raw=Number(req.nextUrl.searchParams.get("days")||7);
 const days=[7,14,30].includes(raw)?raw:7;
 try{
  const db=await autoDb();await ensureReports(db);
  const [stats,history]=await Promise.all([
   metrics(db,chatId,days),
   db.query(`SELECT id,period_days,report,created_at FROM moment_learning_reports
    WHERE license_id=$1 AND chat_id=$2 ORDER BY id DESC LIMIT 24`,[license.id,chatId])
  ]);
  const snapshots=history.rows.map((x:{id:string;period_days:number;report:LearningReport;created_at:string})=>({
   id:String(x.id),periodDays:Number(x.period_days),generatedAt:x.created_at,
   stats:x.report.stats,findings:x.report.findings.map(f=>({id:f.id,severity:f.severity,title:f.title}))
  }));
  const prev=history.rows.find((x:{period_days:number})=>Number(x.period_days)===days);
  return respond({current:createReport(chatId,stats,prev?.report?.stats||null),history:snapshots,
   note:"학습은 실제 운영 통계를 기반으로 개선 가능성을 탐색하며, 모델 가중치·운영 설정·코드를 자동 변경하지 않습니다"});
 }catch(e){
  console.error("learning report read",e instanceof Error?e.name:"unknown");
  return respond({error:"학습 분석 보고서를 불러오지 못했습니다"},503);
 }
}
export async function POST(req:NextRequest){
 const license=await licensedAccess(req);
 if(!license)return respond({error:"로그인 또는 라이선스 권한을 확인해 주세요"},403);
 if(!sameSiteRequest(req))return respond({error:"요청 출처를 확인해 주세요"},403);
 let payload:{chatId?:string;days?:number}={};
 try{const body=await req.text();if(body.length>1500)return respond({error:"요청 용량을 초과했습니다"},413);payload=JSON.parse(body)}catch{return respond({error:"요청값을 확인해 주세요"},400)}
 const chatId=safeChatId(payload.chatId);
 if(!chatId||await tenantOwnerForChat(chatId)!==license.id)return respond({error:"본인 그룹만 확인할 수 있습니다"},403);
 const days=[7,14,30].includes(payload.days||7)?payload.days||7:7;
 try{
  const db=await autoDb();await ensureReports(db);
  const [stats,previous]=await Promise.all([
   metrics(db,chatId,days),
   db.query(`SELECT report FROM moment_learning_reports WHERE license_id=$1 AND chat_id=$2
    AND period_days=$3 ORDER BY id DESC LIMIT 1`,[license.id,chatId,days])
  ]);
  const report=createReport(chatId,stats,(previous.rows[0]?.report as LearningReport|undefined)?.stats||null);
  const record=await db.query(`INSERT INTO moment_learning_reports(license_id,chat_id,period_days,report)
   VALUES($1,$2,$3,$4::jsonb) RETURNING id::text`,[license.id,chatId,days,JSON.stringify(report)]);
  return respond({ok:true,id:record.rows[0]?.id,report,saved:true,automaticChanges:false});
 }catch(e){
  console.error("learning report save",e instanceof Error?e.name:"unknown");
  return respond({error:"개선점 탐색 또는 기록에 실패했습니다"},503);
 }
}
