const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const ts=require("typescript");
const source=fs.readFileSync(path.join(__dirname,"..","lib","conversation-policy.ts"),"utf8");
const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}});
const exportedFunctions={};
vm.runInNewContext(outputText,{exports:exportedFunctions,require,module:{exports:exportedFunctions}});
const {participationCooldownMs,eligibleConversationCandidates,selectConversationCandidates,mayQueueAiTurn,maySendAiTurn,nextTurnAllowed}=exportedFunctions;
let tests=0;
function check(label,callback){callback();console.log("PASS",label);tests++;}
const group=n=>Array.from({length:n},(_,i)=>({accountId:"account_"+String(i+1).padStart(2,"0"),interests:i%3===0?"반도체,삼성전자":"배당주",frequency:i%4===0?"quiet":"balanced"}));
check("one account never loops with itself",()=>{
 const a=group(1);
 assert.equal(eligibleConversationCandidates(a,new Map(),a[0].accountId,Date.now(),2).length,0);
 assert.equal(nextTurnAllowed(1,true,1),false);
});
check("10 accounts respect single-turn shortlist",()=>{
 const selected=selectConversationCandidates(group(10),"반도체",new Map(),0,16);
 assert.equal(selected.length,10);assert.equal(new Set(selected.map(x=>x.accountId)).size,10);
});
check("20 and 50 accounts select at most 16 at once",()=>{
 for(const n of [20,50]){
  const selected=selectConversationCandidates(group(n),"삼성전자",new Map(),n,16);
  assert.equal(selected.length,16);
  assert.equal(new Set(selected.map(x=>x.accountId)).size,16);
 }
});
check("50 accounts are not starved by persistent first-16 preference",()=>{
 const people=group(50).map(p=>({...p,interests:""}));
 const seen=new Set();
 for(let i=0;i<50;i++)for(const p of selectConversationCandidates(people,"대화",new Map(),i,16))seen.add(p.accountId);
 assert.equal(seen.size,50);
});
check("relevant interests are prioritized",()=>{
 const list=[{accountId:"a",interests:"배당"},{accountId:"b",interests:"반도체,삼성전자"}];
 assert.equal(selectConversationCandidates(list,"삼성전자 반도체 수급",new Map(),0,1)[0].accountId,"b");
});
check("quiet, balanced, active cooldowns",()=>{
 assert.equal(participationCooldownMs("quiet"),600000);
 assert.equal(participationCooldownMs("balanced"),180000);
 assert.equal(participationCooldownMs("active"),90000);
});
check("avoid consecutive turns from same persona",()=>{
 const a=group(10),previous=a[0].accountId;
 assert.equal(eligibleConversationCandidates(a,new Map(),previous,1000000,2).some(p=>p.accountId===previous),false);
});
check("follow-up participants have shorter cross-thread cooldown than fresh topics",()=>{
 const people=group(3).map(x=>({...x,frequency:"balanced"}));
 const lastSpoke=new Map([[people[0].accountId,1000000],[people[1].accountId,1000000]]);
 const early=eligibleConversationCandidates(people,lastSpoke,people[2].accountId,1010000,2);
 assert.equal(early.length,0);
 const follow=eligibleConversationCandidates(people,lastSpoke,people[2].accountId,1040000,2);
 assert.equal(follow.length,2);
 const initial=eligibleConversationCandidates(people,lastSpoke,people[2].accountId,1040000,1);
 assert.equal(initial.length,0);
 const quiet=eligibleConversationCandidates([{accountId:"q",frequency:"quiet"}],new Map([["q",1000000]]),null,1040000,2);
 assert.equal(quiet.length,0);
 const conversational=eligibleConversationCandidates(people,lastSpoke,people[2].accountId,1020000,3);
 assert.equal(conversational.length,2);
});
check("stop and new human invalidate pending decisions",()=>{
 assert.equal(mayQueueAiTurn(false,false,"deciding"),false);
 assert.equal(mayQueueAiTurn(true,true,"deciding"),false);
 assert.equal(mayQueueAiTurn(true,false,"deciding"),true);
});
check("unconfirmed or cancelled send is never eligible",()=>{
 assert.equal(maySendAiTurn(true,false,"waiting",true),true);
 assert.equal(maySendAiTurn(false,false,"waiting",true),false);
 assert.equal(maySendAiTurn(true,true,"waiting",true),false);
 assert.equal(maySendAiTurn(true,false,"cancelled",true),false);
 assert.equal(maySendAiTurn(true,false,"waiting",false),false);
});
check("bounded exchange ends after 3 turns",()=>{
 assert.equal(nextTurnAllowed(1,true,10),true);
 assert.equal(nextTurnAllowed(2,true,10),true);
 assert.equal(nextTurnAllowed(3,true,10),false);
 assert.equal(nextTurnAllowed(2,false,10),false);
});
check("group candidate selection is independently scoped",()=>{
 const first=selectConversationCandidates(group(10),"",new Map(),0,3);
 const second=selectConversationCandidates(group(20).map(x=>({...x,accountId:"other_"+x.accountId})),"",new Map(),0,3);
 assert.equal(first.every(x=>!x.accountId.startsWith("other_")),true);
 assert.equal(second.every(x=>x.accountId.startsWith("other_")),true);
});
console.log("Conversation policy tests:",tests,"passed");

const settingsSource=fs.readFileSync(path.join(__dirname,"..","lib","conversation-settings.ts"),"utf8");
const settingsOut=ts.transpileModule(settingsSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const settingsFunctions={};
vm.runInNewContext(settingsOut,{exports:settingsFunctions,require,module:{exports:settingsFunctions}});
const {DEFAULT_CONVERSATION_SETTINGS,normalizeConversationSettings,validateConversationSettings,nextConversationDelaySeconds}=settingsFunctions;
check("recommended defaults preserve silent option and bounded responses",()=>{
 assert.equal(DEFAULT_CONVERSATION_SETTINGS.minReplies,3);
 assert.equal(DEFAULT_CONVERSATION_SETTINGS.maxReplies,4);
 assert.equal(DEFAULT_CONVERSATION_SETTINGS.timingMode,"auto");
 assert.equal(nextTurnAllowed(2,true,6,2),false);
 assert.equal(nextTurnAllowed(3,true,6,6),true);
 assert.equal(nextTurnAllowed(6,true,6,8),true);
});
check("automatic and fixed conversation timing",()=>{
 const auto={...DEFAULT_CONVERSATION_SETTINGS,autoMinSeconds:12,autoMaxSeconds:45};
 for(let i=1;i<120;i++){
  const delay=nextConversationDelaySeconds(auto,i);
  assert.ok(delay>=12&&delay<=45);
 }
 assert.equal(nextConversationDelaySeconds({...auto,timingMode:"fixed",fixedDelaySeconds:90},7),90);
});
check("settings validation rejects invalid caps and ranges",()=>{
 const valid={...DEFAULT_CONVERSATION_SETTINGS,minReplies:1,maxReplies:5,timingMode:"fixed"};
 assert.equal(validateConversationSettings(valid).error,null);
 assert.ok(validateConversationSettings({...valid,minReplies:6}).error);
 assert.ok(validateConversationSettings({...valid,autoMinSeconds:60,autoMaxSeconds:30}).error);
 assert.ok(validateConversationSettings({...valid,maxReplies:50}).error);
 assert.equal(normalizeConversationSettings({}).maxReplies,4);
});
check("server director uses per-group settings for turns and cadence",()=>{
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 const sender=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","route.ts"),"utf8");
 const api=fs.readFileSync(path.join(__dirname,"..","app","api","auto-conversation","route.ts"),"utf8");
 const panel=fs.readFileSync(path.join(__dirname,"..","app","conversation-settings-panel.tsx"),"utf8");
 assert.ok(bridge.includes("settings.maxReplies"));
 assert.ok(bridge.includes("settings.observeSeconds"));
 assert.ok(bridge.includes("settings.expirySeconds"));
 assert.ok(bridge.includes("settings.groupCooldownSeconds"));
 assert.ok(bridge.includes("settings.allowFollowups"));
 assert.ok(bridge.includes("conversationSettings:normalizeConversationSettings(last.conversation_settings)"));
 assert.ok(bridge.includes("spoken.has(p.accountId)"));
 assert.ok(sender.includes("nextConversationDelaySeconds(settings,jobId)"));
 assert.ok(api.includes("export async function PUT"));
 assert.ok(panel.includes("이 그룹 설정 저장"));
});

check("director allows configured response counts above legacy 3",()=>{
 const director=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(director.includes("Math.min(8,Math.max(1,Number(input?.conversationStep)||1))"));
 const detailed=fs.readFileSync(path.join(__dirname,"..","lib","master-detailed.ts"),"utf8");
 assert.ok(detailed.includes("그룹 세부설정의 최대 참여 인원"));
});

check("10-level sensitivity thresholds are ordered and actually gate replies",()=>{
 const scores=Array.from({length:10},(_,i)=>settingsFunctions.sensitivityMinScore(i+1));
 assert.equal(scores.length,10);
 assert.ok(scores.every((score,i)=>i===0||score>scores[i-1]));
 assert.equal(settingsFunctions.DEFAULT_CONVERSATION_SETTINGS.sensitivityLevel,5);
 assert.equal(settingsFunctions.passesSensitivity(50,1),true);
 assert.equal(settingsFunctions.passesSensitivity(50,10),false);
 assert.equal(settingsFunctions.passesSensitivity(90,10),true);
});
check("sensitivity level validates and preserves previous saved group settings",()=>{
 const standard={...DEFAULT_CONVERSATION_SETTINGS};
 assert.equal(validateConversationSettings({...standard,sensitivityLevel:1}).error,null);
 assert.equal(validateConversationSettings({...standard,sensitivityLevel:10}).error,null);
 assert.ok(validateConversationSettings({...standard,sensitivityLevel:0}).error);
 assert.ok(validateConversationSettings({...standard,sensitivityLevel:11}).error);
 const previous={...standard};delete previous.sensitivityLevel;
 assert.equal(validateConversationSettings(previous).settings.sensitivityLevel,5);
 assert.equal(normalizeConversationSettings(previous).sensitivityLevel,5);
});
check("sensitivity is wired through settings UI and live AI director",()=>{
 const panel=fs.readFileSync(path.join(__dirname,"..","app","conversation-settings-panel.tsx"),"utf8");
 const director=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(panel.includes('update("sensitivityLevel"'));
 assert.ok(panel.includes('type="range" min={1} max={10}'));
 assert.ok(director.includes('relevanceScore<effectiveThreshold'));
 assert.ok(director.includes('reason:"SENSITIVITY_FILTER"'));
 assert.ok(director.includes("sensitivity:runtimeSettings.sensitivityLevel"));
});

check("director can borrow another authorized account's key without crossing group",()=>{
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(discussion.includes("credentialCandidates"));
 assert.ok(discussion.includes("authorizedAccounts.includes(id)"));
 assert.ok(discussion.includes("for(const account of credentialCandidates)"));
 assert.ok(discussion.includes("checkAiBudget(account)"));
});
check("operator group screen diagnoses key, persona and active account availability",()=>{
 const api=fs.readFileSync(path.join(__dirname,"..","app","api","auto-conversation","route.ts"),"utf8");
 const screen=fs.readFileSync(path.join(__dirname,"..","app","group-live-inbox.tsx"),"utf8");
 assert.ok(api.includes("no_api_key"));
 assert.ok(api.includes("withPersona"));
 assert.ok(api.includes("unprocessedMessages"));
 assert.ok(screen.includes("자동 반응 연결 진단"));
});

check("unread inbox cursor is used directly to discover new human messages",()=>{
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 assert.ok(bridge.includes("WHERE chat_id=$1 AND id>$2::bigint"));
 assert.ok(bridge.includes("ORDER BY id DESC LIMIT 1"));
 assert.ok(bridge.includes("const fresh=pending.rows[0]"));
 assert.ok(bridge.includes("[chatId,fresh.id]"));
});

const rethinkSource=fs.readFileSync(path.join(__dirname,"..","lib","director-response-policy.ts"),"utf8");
const rethinkModule=ts.transpileModule(rethinkSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const reconsider={};vm.runInNewContext(rethinkModule,{exports:reconsider,module:{exports:reconsider}});
check("sensitivity 2 re-evaluates informative market briefings, not generic chat",()=>{
 const report="여러분 오늘은 삼성전자와 반도체 업황에 관한 흐름을 분석하겠습니다. 기업의 실적 개선 기대와 수급 변화가 주가에 영향을 줄 수 있습니다.";
 const opts={director:true,followUp:false,sensitivityLevel:2,message:report,firstDecision:"silent",firstTurns:0};
 assert.equal(reconsider.shouldReconsiderSilent(opts),true);
 assert.equal(reconsider.shouldReconsiderSilent({...opts,sensitivityLevel:5}),false);
 assert.equal(reconsider.shouldReconsiderSilent({...opts,followUp:true}),false);
 assert.equal(reconsider.shouldReconsiderSilent({...opts,message:"안녕하세요. 좋은 하루!"}),false);
 assert.equal(reconsider.shouldReconsiderSilent({...opts,firstTurns:1}),false);
});
check("reconsideration uses one bounded AI call and still passes dedup and safety filters",()=>{
 const route=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(route.includes("shouldReconsiderSilent({director:directorMode"));
 assert.ok(route.includes("AbortSignal.timeout(18000)"));
 assert.ok(route.includes('if(next&&next.decision==="reply"'));
 assert.ok(route.indexOf("shouldReconsiderSilent({director:directorMode")<route.indexOf("const normalize=(v:string)"));
});

const chatPresentationSource=fs.readFileSync(path.join(__dirname,"..","lib","chat-presentation.ts"),"utf8");
const chatPresentationJS=ts.transpileModule(chatPresentationSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const chatPresentation={};vm.runInNewContext(chatPresentationJS,{exports:chatPresentation,module:{exports:chatPresentation}});
check("Telegram HTML-grounded member messages are short and professional reports may have paragraphs",()=>{
 const policy=chatPresentation.GROUP_CHAT_STYLE_RULES;
 assert.ok(policy.includes("일반 참여 계정"));
 assert.ok(policy.includes("전문가"));
 assert.ok(policy.includes("실제 개행"));
 const brief="반도체는 실적이 관건이겠네요";
 assert.equal(chatPresentation.normalizeChatReply(brief,"member"),brief);
 const raw="앞서 제시된 전망을 보면 기술적 반등 가능성은 남아 있습니다. 다만 외국인 수급이 이 구간에서 다시 유입되는지 확인하는 과정이 필요합니다. 단순히 주가만 반등했다는 이유로 매수세가 확정됐다고 해석하기는 어렵습니다.";
 const formatted=chatPresentation.normalizeChatReply(raw+" 또한 다음 거래일의 거래량과 업황 변화를 함께 확인하면서 판단을 조정하는 것이 필요합니다.","expert");
 assert.ok(formatted.includes("\n\n"));
 assert.ok(chatPresentation.normalizeChatReply("첫 의견\n\n다른 관점","member").includes("\n\n"));
 const route=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(route.includes("compileVoicePrompt({"));
 assert.ok(route.includes("normalizeChatReply(str(reply.text"));
});

const nineExportSource=fs.readFileSync(path.join(__dirname,"..","lib","telegram-dialogue-engine.ts"),"utf8");
const nineExportModule=ts.transpileModule(nineExportSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const nineExport={};vm.runInNewContext(nineExportModule,{exports:nineExport,module:{exports:nineExport}});
check("nine HTML exports become aggregate defaults, not raw private chat or human identities",()=>{
 assert.equal(nineExport.TELEGRAM_DIALOGUE_BASELINE.files,9);
 assert.equal(nineExport.TELEGRAM_DIALOGUE_BASELINE.totalMessages,7582);
 assert.equal(nineExport.TELEGRAM_DIALOGUE_BASELINE.memberMessages,6419);
 assert.equal(nineExport.TELEGRAM_DIALOGUE_BASELINE.expertMessages,893);
 assert.ok(!nineExportSource.includes("돈많은백수"));
 assert.ok(!nineExportSource.includes("최석준 프로"));
});
check("nine-export dialogue engine distinguishes report, question, acknowledgement, and unsafe borrowing",()=>{
 assert.equal(nineExport.classifyDialogueMessage("감사합니다"),"ack");
 assert.equal(nineExport.classifyDialogueMessage("삼성전자 오늘 주가는 어떻게 보시나요?"),"question");
 assert.equal(nineExport.classifyDialogueMessage("오늘 반도체 업황을 분석해보겠습니다. 향후 실적이 개선되는지 확인하고 이 흐름이 주가에 얼마나 반영되었는지 판단할 필요가 있습니다."),"market_report");
 assert.equal(nineExport.classifyDialogueMessage("집담보로 대출받아서 몰빵하겠습니다"),"risk");
 assert.equal(nineExport.classifyDialogueMessage("오늘 저녁 식사는 드셨어요"),"social");
 const context=nineExport.analyzeDialogue("집담보로 대출받아서 몰빵하겠습니다",[],false);
 assert.equal(context.kind,"risk");
 assert.ok(context.contextNotes.join(" ").includes("칭찬하거나 성공담처럼"));
});
check("nine-export context controls live AI prompt while preserving existing persona rules",()=>{
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(discussion.includes("analyzeDialogue(human||topic,realHumanHistory,false)"));
 assert.ok(discussion.includes("analyzeDialogue(human||topic,realHumanHistory,false)"));
 assert.ok(discussion.includes("compileDirectorPrompt({"));
 assert.ok(discussion.includes("personalPrompt:p.prompt"));
 assert.ok(discussion.includes("normalizeChatReply("));
 const cfg=nineExport.analyzeDialogue("삼성전자 주가에 대한 전망은 실적 변화에 달려 있습니다. 시장 기대가 얼마나 선반영되어 있는지를 확인할 필요가 있습니다.",[],false);
 assert.ok(nineExport.buildTelegramDialogueInstructions(cfg).includes("7,582")===false);
 assert.ok(nineExport.buildTelegramDialogueInstructions(cfg).includes("6,419"));
});

const receiverSource=fs.readFileSync(path.join(__dirname,"..","lib","receiver-voice.ts"),"utf8");
const receiverCompiled=ts.transpileModule(receiverSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const receiver={};vm.runInNewContext(receiverCompiled,{exports:receiver,module:{exports:receiver}});
check("nonexpert member must not preach like a professional analyst",()=>{
 const bad="삼성전자와 SK하이닉스의 주가 흐름은 각각의 실적뿐 아니라 외부 시장 요인에도 영향을 받습니다. 따라서 업황이 개선되더라도 개별 기업의 실적 발표 후 주가 반응이 다를 수 있다는 점을 유념해야 할 것 같습니다.";
 assert.equal(receiver.isPresenterVoiceForMember(bad),true);
 assert.equal(receiver.isPresenterVoiceForMember("삼전도 실적이 중요하겠네요"),false);
 assert.equal(receiver.isPresenterVoiceForMember("생각보다 차이가 크군요 ㅎㅎ"),false);
 assert.equal(receiver.isPresenterVoiceForMember("수급도 같이 봐야겠어요"),false);
 const director=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(director.includes("isPresenterVoiceForMember(message)"));
 assert.ok(director.includes("const polishedTurns=await Promise.all("));
 assert.ok(director.includes("isPresenterVoiceForMember(message)"));
 assert.ok(director.includes('role:"system"'));
});

const followupSource=fs.readFileSync(path.join(__dirname,"..","lib","followup-dialogue.ts"),"utf8");
const followupCompiled=ts.transpileModule(followupSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const followup={};vm.runInNewContext(followupCompiled,{exports:followup,module:{exports:followup}});
check("follow-up can reply to original message or previous AI with purposeful acknowledgment",()=>{
 for(const mode of ["SOURCE_REPLY","PEER_ACK","PEER_QUESTION","PEER_ANSWER","PEER_DIFFERENT_VIEW"]){
  assert.equal(followup.isFollowupRelation(mode),true);
 }
 assert.equal(followup.isFollowupRelation("FAKE_RELATION"),false);
 assert.equal(followup.followupIsSubstantive("맞아요","PEER_ACK"),false);
 assert.equal(followup.followupIsSubstantive("맞아요 기업마다 실적 차이가 있긴 하겠네요","PEER_ACK"),true);
 assert.equal(followup.followupIsSubstantive("그럼 삼성전자 쪽 수급은 어떤가요?","PEER_QUESTION"),true);
 assert.equal(followup.followupIsSubstantive("무조건 오른다","PEER_QUESTION"),false);
});
check("live AI director receives last turn and chooses peer vs original relationship",()=>{
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 assert.ok(discussion.includes("relationshipState:relationshipPlan.state"));
 assert.ok(discussion.includes("followupRelation"));
 assert.ok(discussion.includes("followupIsSubstantive"));
 assert.ok(bridge.includes("lastAiTurn:lastAi?"));
 assert.ok(bridge.includes("settings.allowFollowups"));
});

const incrementalFlowSource=fs.readFileSync(path.join(__dirname,"..","lib","conversation-flow-planner.ts"),"utf8");
const incrementalFlowJS=ts.transpileModule(incrementalFlowSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const incrementalFlow={};vm.runInNewContext(incrementalFlowJS,{exports:incrementalFlow,module:{exports:incrementalFlow}});
check("new channel exports extend rather than replace earlier multi-member HTML baseline",()=>{
 assert.equal(incrementalFlow.PRESENTER_CONTINUITY_BASELINE.files,8);
 assert.equal(incrementalFlow.PRESENTER_CONTINUITY_BASELINE.textMessages,6987);
 assert.equal(incrementalFlow.PRESENTER_CONTINUITY_BASELINE.distinctVisibleAuthors,1);
 assert.equal(nineExport.TELEGRAM_DIALOGUE_BASELINE.files,9);
});
check("conversation flow distinguishes presenter series, peer follow-up, topic change and closing",()=>{
 const expert=[{speaker:"발제",text:"삼성전자 수급을 보겠습니다"},{speaker:"발제",text:"삼성전자 거래량 변화입니다"}];
 const series=incrementalFlow.planConversationFlow({root:"삼성전자 상승 흐름",history:expert,followUp:false});
 assert.equal(series.samePresenterSequence,true);
 assert.equal(series.shouldAvoidArtificialContinuation,false);
 const peer=incrementalFlow.planConversationFlow({root:"삼성전자 업황",history:expert,lastAiTurn:{speakerAccountId:"A",text:"실적이 더 중요하겠네요"},followUp:true});
 assert.equal(peer.target,"LATEST_PARTICIPANT");
 const close=incrementalFlow.planConversationFlow({root:"오늘은 여기서 마무리하겠습니다",history:expert,followUp:false});
 assert.equal(close.phase,"CLOSE");
 assert.equal(close.target,"LISTEN");
 const shifted=incrementalFlow.planConversationFlow({root:"원유 가격 전망",history:[{speaker:"진행",text:"삼성전자 실적에 대한 안내"}],followUp:false});
 assert.equal(shifted.phase,"SHIFT");
});
check("flow decisions reach production AI prompt, retaining original dialogue and persona rules",()=>{
 const api=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(api.includes("planConversationFlow({root:human||topic,history"));
 assert.ok(api.includes("flowPhase:flowPlan.phase"));
 assert.ok(api.includes("compileDirectorPrompt({"));
 assert.ok(api.includes("personalPrompt:p.prompt"));
});

check("flow stages and reply targets are observable in operator decision records",()=>{
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 assert.ok(discussion.includes("flowPhase:flowPlan.phase"));
 assert.ok(discussion.includes("flowTarget:flowPlan.target"));
 assert.ok(bridge.includes("const flowTag="));
 assert.ok(bridge.includes("auditedReason"));
});

const v3Source=fs.readFileSync(path.join(__dirname,"..","lib","dialogue-orchestrator-v3.ts"),"utf8");
const v3Js=ts.transpileModule(v3Source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const v3={};vm.runInNewContext(v3Js,{exports:v3,module:{exports:v3}});
check("integrated v3 orchestration respects closed threads and active human discussion",()=>{
 const closing=incrementalFlow.planConversationFlow({root:"오늘은 여기서 마무리하겠습니다",history:[],followUp:false});
 const closed=v3.assembleDialogueDirective(nineExport.analyzeDialogue("오늘은 여기서 마무리하겠습니다"),closing,DEFAULT_CONVERSATION_SETTINGS,false);
 assert.equal(closed.priority,"LISTEN");
 assert.equal(closed.allowedRelations.length,0);
 const humanActive=nineExport.analyzeDialogue("삼성전자 실적 움직임이 궁금하네요",[
  {speaker:"A",text:"종목이 많이 움직였네요"},
  {speaker:"B",text:"외국인 수급도 확인했어요"},
  {speaker:"C",text:"실적 발표가 먼저네요"}]);
 assert.equal(v3.assembleDialogueDirective(humanActive,
  incrementalFlow.planConversationFlow({root:"삼성전자 실적 움직임이 궁금하네요",history:[],followUp:false}),
  DEFAULT_CONVERSATION_SETTINGS,false).priority,"QUESTION_FIRST");
});
check("v3 follow-up relationship honors group settings and keeps peer discussion bounded",()=>{
 const flow=incrementalFlow.planConversationFlow({root:"삼성전자 업황",history:[],
  lastAiTurn:{speakerAccountId:"A",text:"실적이 먼저일 것 같아요"},followUp:true});
 const analysis=nineExport.analyzeDialogue("삼성전자 업황",[],false);
 const enabled=v3.assembleDialogueDirective(analysis,flow,{...DEFAULT_CONVERSATION_SETTINGS,allowFollowups:true},true);
 assert.equal(enabled.priority,"TOPIC_FOLLOWUP");
 assert.equal(enabled.allowedRelations.includes("PEER_ACK"),true);
 const disabled=v3.assembleDialogueDirective(analysis,flow,{...DEFAULT_CONVERSATION_SETTINGS,allowFollowups:false},true);
 assert.equal(disabled.allowedRelations.includes("PEER_ACK"),false);
});
check("market analysis summary is not mistaken for a conversation farewell",()=>{
 const summary=incrementalFlow.planConversationFlow({root:"오늘 분석을 정리하겠습니다. 삼성전자 실적과 외국인 수급 변화는 함께 확인해야 합니다.",history:[],followUp:false});
 assert.notEqual(summary.phase,"CLOSE");
 const closing=incrementalFlow.planConversationFlow({root:"오늘은 여기서 마무리하겠습니다",history:[],followUp:false});
 assert.equal(closing.phase,"CLOSE");
});
check("v3 directive is applied to production API and signoff silence is audited",()=>{
 const api=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(api.includes("assembleDialogueDirective(dialogueAnalysis,flowPlan,runtimeSettings,followUp)"));
 assert.ok(api.includes("relationshipState:relationshipPlan.state"));
 assert.ok(api.includes('reason:"FLOW_CLOSED"'));
});

const fingerprintsSource=fs.readFileSync(path.join(__dirname,"..","lib","persona-voice-fingerprint.ts"),"utf8");
const fingerprintsJs=ts.transpileModule(fingerprintsSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const voice={};vm.runInNewContext(fingerprintsJs,{exports:voice,module:{exports:voice}});
check("six personas retain distinct account-bound voice guidance",()=>{
 const samples=[
  {accountId:"p1",name:"윤미정",role:"일반 참여",style:"",prompt:"호기심 많고 질문을 잘합니다"},
  {accountId:"p2",name:"김태훈",role:"일반 참여",style:"",prompt:"현실적이고 담백하게 답변"},
  {accountId:"p3",name:"박영식",role:"일반 참여",style:"",prompt:"조용하고 과묵한 관망형"},
  {accountId:"p4",name:"이경숙",role:"일반 참여",style:"",prompt:"위험과 손절을 경계하는 신중함"},
  {accountId:"p5",name:"최성호",role:"일반 참여",style:"",prompt:"차트 수급 분석형"},
  {accountId:"p6",name:"정수진",role:"일반 참여",style:"",prompt:"따뜻하고 다정한 말투"}
 ];
 const angles=samples.map(p=>voice.voiceProfileFor(p).angle);
 assert.equal(new Set(angles).size,6);
 for(const p of samples){
  assert.equal(voice.voiceProfileFor(p).key,p.accountId);
  assert.ok(voice.personaVoicePrompt(p,voice.voiceProfileFor(p)).includes("관리자가 저장한 개별 프롬프트"));
 }
});
check("repeating similar endings and formal -습니다 style are guarded",()=>{
 assert.equal(voice.endingMarker("실적이 중요하겠네요"),"겠네요");
 assert.equal(voice.endingRegister("실적을 확인했습니다."),"formal");
 assert.equal(voice.endingRegister("다시 지켜보겠습니다."),"formal");
 assert.equal(voice.endingRegister("좀 다르게 보이네요."),"casual_politely");
 assert.equal(voice.voiceCollision("이 부분도 확인했습니다.",["확인해 보겠습니다.","그렇습니다.","참고했습니다.","정리했습니다."]).reason,"FORMAL_REGISTER_OVERUSED");
 assert.equal(voice.voiceCollision("이 부분도 확인했습니다.",["확인해 보겠습니다.","그렇습니다.","잠시 보죠"]).reason,"");
 assert.equal(voice.voiceCollision("이것도 기다려야겠네요",["글쎄요 기다려야겠네요","수급 확인해야겠네요","참고해야겠네요"]).collision,true);
 assert.equal(voice.voiceCollision("정확히 어떤 실적을 말씀하시는 건가요?",["수급 확인해야겠네요","참고해야겠네요"]).collision,false);
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(discussion.includes("voiceGuidance:personaVoicePrompt(p,voices[i])"));
 assert.ok(discussion.includes("voiceCollision(original,history.slice(-8)"));
 assert.ok(discussion.includes("lastRegisters:history.slice(-6).map(x=>endingRegister(x.text))"));
 assert.ok(discussion.includes("voiceCollision(message,history.slice(-8)"));
});

check("live auto coordinator preserves per-account individual prompt above legacy shared persona",()=>{
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 assert.ok(bridge.includes("prompt:[p?.prompt?.trim(),profile?.description?.trim()]"));
 assert.ok(bridge.includes("[기존 마스터 계정 참고 설명]"));
 assert.ok(bridge.includes("name:p?.name||profile?.name||fallback.name"));
});

const peerPolicySource=fs.readFileSync(path.join(__dirname,"..","lib","peer-continuation-policy.ts"),"utf8");
const peerPolicyJs=ts.transpileModule(peerPolicySource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const peerPolicy={};vm.runInNewContext(peerPolicyJs,{exports:peerPolicy,module:{exports:peerPolicy}});
check("sensitive follow-ups are valued as conversation, not required to add market facts",()=>{
 assert.ok(peerPolicy.peerSensitivityThreshold(1,15)<15);
 assert.ok(peerPolicy.peerSensitivityThreshold(2,23)<23);
 assert.equal(peerPolicy.peerSensitivityThreshold(5,47),47);
 const originalQuestion=nineExport.analyzeDialogue("삼성전자도 같이 볼까요?",[],false);
 const follow=incrementalFlow.planConversationFlow({root:"삼성전자도 같이 볼까요?",history:[],lastAiTurn:{speakerAccountId:"A",text:"실적부터 봐야 할 것 같은데요"},followUp:true});
 const directive=v3.assembleDialogueDirective(originalQuestion,follow,{...DEFAULT_CONVERSATION_SETTINGS,allowFollowups:true},true);
 assert.equal(directive.priority,"TOPIC_FOLLOWUP");
 assert.ok(directive.allowedRelations.includes("PEER_ACK"));
});
check("one bounded second pass allowed for active peer conversation but not for forced chatter",()=>{
 const req={followUp:true,allowFollowups:true,conversationStep:2,maxReplies:3,
  sensitivityLevel:2,lastAiText:"실적이 생각보다 중요하겠네요",decision:"silent",turnCount:0};
 assert.equal(peerPolicy.shouldReconsiderPeerSilence(req),true);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,conversationStep:4,maxReplies:4}),true);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,conversationStep:5,maxReplies:5}),false);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,maxReplies:1}),false);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,sensitivityLevel:5}),false);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,followUp:false}),false);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,lastAiText:"네"}),false);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,decision:"reply",turnCount:1}),false);
 assert.equal(peerPolicy.shouldReconsiderPeerSilence({...req,decision:"reply",turnCount:0}),true);
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(discussion.includes("shouldReconsiderPeerSilence("));
 assert.ok(discussion.includes("effectiveThreshold"));
 assert.ok(discussion.includes("shouldReconsiderPeerSilence("));
});

check("third-turn A-B-A can resume without same-id consecutive send",()=>{
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 assert.ok(bridge.includes("allowBoundedReturn=task===\"followup\"&&step>=3&&step<=4"));
 assert.ok(bridge.includes("allowBoundedReturn||!spoken.has(p.accountId)"));
 assert.ok(source.includes("p.accountId===currentSpeaker"));
 assert.equal(nextTurnAllowed(2,true,2,3),true);
 assert.equal(nextTurnAllowed(3,true,2,3),false);
});

check("operator can diagnose follow-up disabled or one-turn max and set bounded banter preset",()=>{
 const panel=fs.readFileSync(path.join(__dirname,"..","app","conversation-settings-panel.tsx"),"utf8");
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 assert.ok(panel.includes("티키타카 추천 설정"));
 assert.ok(panel.includes("minReplies:3,maxReplies:4"));
 assert.ok(panel.includes("maxReplies<2"));
 assert.ok(bridge.includes("latestDecision:decision.rows[0]||null"));
 assert.ok(bridge.includes("conversationSettings:normalizeConversationSettings(last.conversation_settings)"));
});

check("natural Telegram member chat strips only artificial terminal periods",()=>{
 assert.equal(chatPresentation.normalizeChatReply("오늘 하루 고생 많으셨어요.","member"),"오늘 하루 고생 많으셨어요");
 assert.equal(chatPresentation.normalizeChatReply("그 부분은 아직 모르겠어요. 좀 더 볼게요.","member"),"그 부분은 아직 모르겠어요 좀 더 볼게요");
 assert.equal(chatPresentation.normalizeChatReply("이번 3.5%는 어떻게 보세요?","member"),"이번 3.5%는 어떻게 보세요?");
 assert.equal(chatPresentation.normalizeChatReply("네... ㅎㅎ","member"),"네... ㅎㅎ");
 assert.equal(chatPresentation.normalizeChatReply("감사합니다!\n내일 뵈어요.","member"),"감사합니다!\n내일 뵈어요");
 assert.equal(chatPresentation.normalizeChatReply("오늘 설명 감사합니다.","expert"),"오늘 설명 감사합니다.");
 assert.equal(chatPresentation.normalizeChatReply("장중 3.5% 상승. 이건 좀 더 봐야겠어요.","member"),"장중 3.5% 상승 이건 좀 더 봐야겠어요");
});
const chatMomentsSource=fs.readFileSync(path.join(__dirname,"..","lib","conversation-moment.ts"),"utf8");
const chatMomentsJS=ts.transpileModule(chatMomentsSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const chatMoments={};vm.runInNewContext(chatMomentsJS,{exports:chatMoments,module:{exports:chatMoments}});
check("natural style switches with actual social situation, not identical praise",()=>{
 assert.equal(chatMoments.classifyChatMoment("오늘은 여기까지 마무리하겠습니다"),"FAREWELL");
 assert.equal(chatMoments.classifyChatMoment("오늘 수고하셨습니다"),"APPRECIATION");
 assert.equal(chatMoments.classifyChatMoment("주가가 더 오를까요?"),"QUESTION");
 assert.equal(chatMoments.classifyChatMoment("삼성전자 차트와 거래량"),"MARKET_REACTION");
 assert.ok(chatMoments.chatMomentPrompt("FAREWELL").includes("모든 계정"));
 assert.ok(chatMoments.chatMomentPrompt("CASUAL").includes("일상"));
 const route=fs.readFileSync(path.join(__dirname,"..","app/api/discussion/route.ts"),"utf8");
 assert.ok(route.includes("const chatMoment=classifyChatMoment("));
 assert.ok(route.includes("followupRelation:parsed.followupRelation,relationshipPlan,flowPlan,chatMoment"));
 assert.ok(route.includes("recentMessages:history.slice(-5),chatMoment"));
});

const socialReactionSrc=fs.readFileSync(path.join(__dirname,"..","lib","social-reaction-policy.ts"),"utf8");
const socialReactionJS=ts.transpileModule(socialReactionSrc,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const socialReaction={};vm.runInNewContext(socialReactionJS,{exports:socialReaction,module:{exports:socialReaction}});
check("sensitive mode recognizes real greetings and farewell as possible one-turn reactions",()=>{
 assert.equal(socialReaction.shouldConsiderSocialReply({sensitivityLevel:2,followUp:false,
  moment:"FAREWELL",kind:"social",message:"금일 수고하셨습니다. 내일 뵙겠습니다"}),true);
 assert.equal(socialReaction.shouldConsiderSocialReply({sensitivityLevel:3,followUp:false,
  moment:"APPRECIATION",kind:"ack",message:"오늘 설명 감사해요"}),true);
 assert.equal(socialReaction.shouldConsiderSocialReply({sensitivityLevel:6,followUp:false,
  moment:"FAREWELL",kind:"social",message:"오늘은 여기까지 마무리하겠습니다"}),false);
 assert.equal(socialReaction.shouldConsiderSocialReply({sensitivityLevel:1,followUp:true,
  moment:"FAREWELL",kind:"social",message:"오늘은 여기까지 마무리하겠습니다"}),false);
 assert.equal(socialReaction.shouldReconsiderSocialSilence({sensitivityLevel:2,followUp:false,
  isSocial:true,decision:"silent",turnCount:0}),true);
 assert.equal(socialReaction.shouldReconsiderSocialSilence({sensitivityLevel:2,followUp:false,
  isSocial:true,decision:"reply",turnCount:1}),false);
});
check("close signs remain silent by default but responsive setting may evaluate one greeting",()=>{
 const api=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(api.includes('&&!socialReplyEligible){'));
 assert.ok(api.includes('||reconsiderSocial||reconsiderEvent){'));
 assert.ok(api.includes("socialEligible:socialReplyEligible"));
 const flowSource=fs.readFileSync(path.join(__dirname,"..","lib","conversation-flow-planner.ts"),"utf8");
 assert.ok(flowSource.includes("shouldAvoidArtificialContinuation:closing"));
 const flow=incrementalFlow.planConversationFlow({root:"삼성전자 거래량이 바뀌었습니다",history:[
  {speaker:"전문가",text:"삼성전자 시황"},{speaker:"전문가",text:"거래량 이야기"}],followUp:false});
 assert.equal(flow.samePresenterSequence,true);
 assert.equal(flow.shouldAvoidArtificialContinuation,false);
});

check("AI participants are not mistaken for three independent real human chatters",()=>{
 const api=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(api.includes("realHumanHistory=history.filter(h=>!aiSpeakerIds.has(h.speaker))"));
 assert.ok(api.includes("analyzeDialogue(human||topic,realHumanHistory,false)"));
 assert.ok(api.includes("history:history.slice(-12)"));
});

check("four-turn chat target waits for eligible peer and never forces synthetic participation",()=>{
 const bridge=fs.readFileSync(path.join(__dirname,"..","app","api","bridge","auto","route.ts"),"utf8");
 const panel=fs.readFileSync(path.join(__dirname,"..","app","conversation-settings-panel.tsx"),"utf8");
 assert.ok(bridge.includes("waiting_eligible_speaker"));
 assert.ok(bridge.includes("status='waiting',next_decision_at=now()+interval '15 seconds'"));
 assert.ok(bridge.includes("created_at>now()-interval '8 minutes'"));
 assert.ok(bridge.includes("step>=3&&step<=4"));
 assert.ok(panel.includes('maxReplies:4'));
 assert.ok(panel.includes('minReplies:3'));
 assert.equal(nextTurnAllowed(3,true,2,4),true);
 assert.equal(nextTurnAllowed(4,true,2,4),false);
});

const relationshipSource=fs.readFileSync(path.join(__dirname,"..","lib","conversation-relationships.ts"),"utf8");
const relationshipJS=ts.transpileModule(relationshipSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const relationships={};vm.runInNewContext(relationshipJS,{exports:relationships,module:{exports:relationships}});
check("director answers the previous AI question instead of repeating the expert source",()=>{
 const first=relationships.analyzeRelationship({previousText:"두산퓨얼셀 거래량이 더 늘어야 할까요?",followUp:true});
 assert.equal(first.state,"OPEN_QUESTION");
 assert.equal(first.preferred,"PEER_ANSWER");
 assert.equal(first.allowed.includes("PEER_ANSWER"),true);
 const opinion=relationships.analyzeRelationship({previousText:"수급은 조금 더 봐야겠어요",followUp:true});
 assert.equal(opinion.state,"OPEN_OPINION");
 assert.equal(opinion.preferred,"PEER_ACK");
 const farewell=relationships.analyzeRelationship({previousText:"오늘도 수고하셨어요 내일 뵙겠습니다",followUp:true});
 assert.equal(farewell.state,"CLOSING");
 assert.equal(farewell.allowed.length,0);
 assert.equal(relationships.analyzeRelationship({followUp:false}).state,"NO_PEER");
 const discussion=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
 assert.ok(discussion.includes("relationshipState:relationshipPlan.state"));
 assert.ok(discussion.includes("individualProposals:rankedIntentions"));
});
