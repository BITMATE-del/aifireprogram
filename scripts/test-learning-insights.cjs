const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),ts=require("typescript");
const base=path.join(__dirname,"..");
const source=fs.readFileSync(path.join(base,"lib/learning-insights.ts"),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const engine={};vm.runInNewContext(js,{exports:engine,module:{exports:engine},Date});
let n=0;function check(t,fn){fn();n++;console.log("PASS",t)}
const sample=(edit={})=>({periodDays:7,totalSessions:30,completedSessions:25,cancelledSessions:4,
 oneTurnSessions:19,threePlusSessions:3,fourPlusSessions:1,zeroTurnSessions:2,
 totalDecisions:65,silentDecisions:24,exchanges:13,delivered:40,failed:4,pending:0,
 directorSilent:8,qualityRejected:6,eligibleMissing:3,errorDecisions:3,...edit});
check("analytics identifies repeated one-turn endings with hard counts",()=>{
 const findings=engine.buildImprovementFindings(sample());
 assert.ok(findings.some(f=>f.id==="EARLY_STOP"&&f.evidence.includes("19")));
 assert.ok(findings.some(f=>f.id==="LOW_MULTITURN"));
 assert.ok(findings.some(f=>f.id==="REPEATED_SILENCE"));
 assert.ok(findings.some(f=>f.id==="QUALITY_FILTER"));
 assert.ok(findings.every(f=>f.requiresApproval===true));
});
check("small sample does not label the service broken",()=>{
 const findings=engine.buildImprovementFindings(sample({totalSessions:2,oneTurnSessions:2,threePlusSessions:0,
  directorSilent:0,qualityRejected:0,eligibleMissing:0,failed:0,errorDecisions:0,cancelledSessions:0}));
 assert.ok(findings.some(f=>f.id==="INSUFFICIENT_SAMPLE"));
 assert.ok(!findings.some(f=>f.id==="EARLY_STOP"));
});
check("snapshots compare improvements against a previous report",()=>{
 const before=sample(),after=sample({oneTurnSessions:12,threePlusSessions:11,failed:1});
 const report=engine.createReport("-1002",after,before,"2026-12-02T00:00:00.000Z");
 assert.equal(report.automaticChanges,false);
 assert.equal(report.sampling,"operational_aggregate");
 assert.equal(report.groupId,"-1002");
 assert.ok(report.changes.some(x=>x.includes("개선")));
 assert.ok(!report.findings.some(x=>x.id==="LOW_MULTITURN"));
});
check("initial report establishes a baseline without claiming progress",()=>{
 const report=engine.createReport("-1002",sample(),null);
 assert.ok(report.changes[0].includes("첫 기준"));
});
check("privacy and authorization checks are included in the live API",()=>{
 const route=fs.readFileSync(path.join(base,"app/api/learning-report/route.ts"),"utf8");
 assert.ok(route.includes("licensedAccess(req)"));
 assert.ok(route.includes("tenantOwnerForChat(chatId)!==license.id"));
 assert.ok(route.includes("sameSiteRequest(req)"));
 assert.ok(route.includes("moment_learning_reports"));
 assert.ok(route.includes("CREATE TABLE IF NOT EXISTS"));
 assert.ok(!route.includes("UPDATE moment_auto_groups"));
 assert.ok(!route.includes("UPDATE moment_workspace_state"));
 const page=fs.readFileSync(path.join(base,"app/tenant/learning/page.tsx"),"utf8");
 assert.ok(page.includes("개선점 탐색 및 기록"));
 assert.ok(page.includes("/api/learning-report"));
});
console.log("Learning analytics regression checks:",n,"passed");
