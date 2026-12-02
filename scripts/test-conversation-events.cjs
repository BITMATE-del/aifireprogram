const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),ts=require("typescript");
const root=path.join(__dirname,"..");
function loadModule(file,imports={}){
 const js=ts.transpileModule(fs.readFileSync(path.join(root,file),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exported={};
 vm.runInNewContext(js,{exports:exported,module:{exports:exported},
  require:(name)=>{if(name in imports)return imports[name];throw Error("Unexpected import "+name)}});
 return exported;
}
const events=loadModule("lib/conversation-event-policy.ts");
const voices=loadModule("lib/persona-voice-fingerprint.ts");
const corpus=loadModule("lib/conversation-corpus-profile.ts");
const quality=loadModule("lib/dialogue-quality.ts",{"./persona-voice-fingerprint":voices,"./conversation-corpus-profile":corpus});
const defaults=loadModule("lib/master-detailed.ts");
const compiler=loadModule("lib/prompt-compiler-v5.ts",{"./master-detailed":defaults,"./conversation-corpus-profile":corpus});
let count=0;function check(title,fn){fn();console.log("PASS",title);count++;}
const news="마이크로소프트, 구글, 아마존, 메타, 오라클 등이 향후 10년간 AI 데이터센터에 수백조 원을 투자할 전망입니다. 투자비용은 예상보다 더 커질 수 있다고 합니다";
const congratulations="김인숙 회원님 축하드립니다\n투자금액 : 4000만원\n마감금액 : 1억5300만원\n수익금액 : 1억1300만원\n좋은 성과를 축하하고 격려합니다";
check("non-question big tech data-center capex is NEWS_SHARE, not no-response",()=>{
 const plan=events.classifyConversationEvent(news);
 assert.equal(plan.kind,"NEWS_SHARE");assert.equal(plan.socialEngagement,true);
 assert.ok(plan.allowedPurposes.includes("OBSERVE"));
 assert.ok(!plan.guidance.includes("수익을 입증"));
});
check("unverified earnings congratulation is distinguished from ordinary wishes",()=>{
 const plan=events.classifyConversationEvent(congratulations);
 assert.equal(plan.kind,"UNVERIFIED_GAIN_NOTICE");assert.equal(plan.requiresVerification,true);
 assert.ok(plan.guidance.includes("검증되지 않은 주장"));
 assert.equal(events.classifyConversationEvent("오늘도 고생 많으셨어요").kind,"SOCIAL");
 assert.equal(events.classifyConversationEvent("회원님 생일 축하드립니다").kind,"CELEBRATION");
});
check("event reassessment runs on regular sensitivity without a question",()=>{
 for(const text of [news,congratulations]){
  const plan=events.classifyConversationEvent(text);
  assert.equal(events.shouldReconsiderEventSilence({plan,followUp:false,director:true,
   sensitivityLevel:5,decision:"silent",turnCount:0,message:text}),true);
  assert.equal(events.shouldReconsiderEventSilence({plan,followUp:false,director:true,
   sensitivityLevel:5,decision:"reply",turnCount:1,message:text}),false);
  assert.equal(events.shouldReconsiderEventSilence({plan,followUp:true,director:true,
   sensitivityLevel:2,decision:"silent",turnCount:0,message:text}),false);
  assert.ok(events.eventReconsiderationInstruction(plan).includes("질문이 없다는 이유만으로"));
 }
});
check("market news response can be concise and contextual without a question",()=>{
 const q=quality.assessMessageQuality({text:"데이터센터 투자 규모가 꽤 크긴 하네요",
  topic:news,role:"member",followUp:false,eventKind:"NEWS_SHARE",recentTexts:[]});
 assert.equal(q.pass,true);assert.equal(q.contextConnected,true);
});
check("neutral congratulation passes, but endorsements of gain figures do not",()=>{
 const base={topic:congratulations,role:"member",followUp:false,
  eventKind:"UNVERIFIED_GAIN_NOTICE",recentTexts:[]};
 assert.equal(quality.assessMessageQuality({...base,text:"회원님 고생 많으셨어요"}).pass,true);
 assert.equal(quality.assessMessageQuality({...base,text:"수익금액 확인됐네요 진짜 1억 원 수익이군요"}).pass,false);
 assert.equal(quality.assessMessageQuality({...base,text:"저도 어제 매수했어요 수익났네요"}).pass,false);
});
check("Sol and Luna prompts share event context but not account credentials or invented gains",()=>{
 const event=events.classifyConversationEvent(congratulations);
 const opts={operatorText:"",sensitivity:2,minimumTarget:3,maxTurns:4,followUp:false,
  activeHumanConversation:false,socialEligible:true,riskMessage:false,flowPhase:"OPEN",
  relationshipState:"NO_PEER",relationshipHint:"원문 반응",allowedRelations:["SOURCE_REPLY"],
  isQuestion:false,eventKind:event.kind,eventGuidance:event.guidance,unverifiedClaim:event.requiresVerification};
 const director=compiler.compileDirectorPrompt(opts);
 assert.ok(director.includes("UNVERIFIED_GAIN_NOTICE"));
 assert.ok(director.includes("미확인 주장"));
 const voice=compiler.compileVoicePrompt({name:"사람A",role:"member",personalPrompt:"담백하고 짧게 답하는 스타일",
  voiceGuidance:"과장하지 않음",relationship:null,situation:"GENERAL",
  eventKind:event.kind,eventGuidance:event.guidance});
 assert.ok(voice.includes("UNVERIFIED_GAIN_NOTICE"));
 assert.ok(voice.includes("검증되지 않은 주장"));
});
check("runtime uses new event path for Sol, Luna and replay, without altering Telegram transport",()=>{
 const s=fs.readFileSync(path.join(root,"app/api/discussion/route.ts"),"utf8");
 for(const token of ["const eventPlan=classifyConversationEvent(","shouldReconsiderEventSilence(",
   "eventReconsiderationInstruction(eventPlan)","eventKind:eventPlan.kind",
   "eventGuidance:eventPlan.guidance","eventKind:eventPlan.kind,",
   "shouldReconsiderPeerSilence("]) assert.ok(s.includes(token),"Missing "+token);
 const bridge=fs.readFileSync(path.join(root,"app/api/bridge/auto/route.ts"),"utf8");
 assert.ok(bridge.includes("source_type='auto'"));
});
check("celebration follow-ups use ordinary session limits rather than a hard stop",()=>{
 const api=fs.readFileSync(path.join(root,"app/api/discussion/route.ts"),"utf8");
 assert.ok(!api.includes('reason:"UNVERIFIED_GAIN_NO_FOLLOWUP"'));
 assert.ok(api.includes("const eventPlan=classifyConversationEvent("));
 assert.ok(api.includes("shouldReconsiderPeerSilence("));
 const plan=events.classifyConversationEvent(congratulations);
 assert.ok(plan.guidance.includes("여러 턴에 걸쳐"));
 assert.ok(plan.guidance.includes("AI 계정임을 명확히 표시"));
});
console.log("Non-question event conversation tests:",count,"passed");
