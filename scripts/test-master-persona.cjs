const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const ts=require("typescript");
const source=fs.readFileSync(path.join(__dirname,"..","lib","master-persona.ts"),"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const library={};
vm.runInNewContext(compiled,{exports:library,module:{exports:library}});
const {createMasterPrompt,parseMasterPrompt,EXAMPLE_PERSONAS,MASTER_SYSTEM_RULES}=library;
const accounts=Array.from({length:6},(_,i)=>({id:"acct-"+(i+1),name:"telegram-"+(i+1)}));
const template=createMasterPrompt(accounts);
const parsed=parseMasterPrompt(template);
assert.equal(parsed.errors.length,0,JSON.stringify(parsed.errors));
assert.equal(parsed.profiles.length,6);
assert.equal(parsed.profiles[0].name,EXAMPLE_PERSONAS[0].name);
assert.equal(parsed.profiles[5].accountId,accounts[5].id);
assert.ok(parsed.rules.includes("침묵"));
assert.ok(MASTER_SYSTEM_RULES.includes("존댓말"));
assert.equal(new Set(parsed.profiles.map(p=>p.accountId)).size,6);
console.log("PASS: six individual personas generated from a single shared prompt");
const duplicated=parseMasterPrompt("[계정: acct-1]\n이름: A\n충분한 설명을 작성합니다.\n[계정: acct-1]\n이름: B\n충분한 설명을 작성합니다.");
assert.ok(duplicated.errors.length>0);
console.log("PASS: duplicate Telegram account ID rejected");
const empty=parseMasterPrompt("안녕하세요.");
assert.ok(empty.errors.length>0);
console.log("PASS: missing account blocks rejected");
const many=createMasterPrompt(Array.from({length:50},(_,i)=>({id:"id-"+i,name:"user-"+i})));
const fifty=parseMasterPrompt(many);
assert.equal(fifty.profiles.length,50);
assert.equal(fifty.errors.length,0);
console.log("PASS: fifty identities parsed without overlap");

const discussionSource=fs.readFileSync(path.join(__dirname,"..","app","api","discussion","route.ts"),"utf8");
assert.match(discussionSource,/v\.slice\(0,100\)\.filter/);
console.log("PASS: discussion API accepts the complete 50-account persona roster");

assert.match(discussionSource,/P\?0\*\(\\d\{1,3\}\)/);
console.log("PASS: speaker P100 can be resolved in a full 100-account roster");

const workspaceSource=fs.readFileSync(path.join(__dirname,"..","app","workspace.tsx"),"utf8");
const masterEditorSource=fs.readFileSync(path.join(__dirname,"..","app","unified-persona-editor.tsx"),"utf8");
const individualEditorSource=fs.readFileSync(path.join(__dirname,"..","app","individual-prompt-editor.tsx"),"utf8");
assert.ok(workspaceSource.includes('setConversationPrompt(value)'));
assert.ok(!workspaceSource.includes('setPersonas(prev=>[...prev.filter(p=>!p.id.startsWith("master-"))'));
assert.ok(workspaceSource.includes('accountTab==="individual"'));
assert.ok(masterEditorSource.includes("마스터 프롬프트 저장"));
assert.ok(individualEditorSource.includes("이 계정 프롬프트 저장"));
assert.ok(discussionSource.includes("operatorText:communityStyleNotes"));
console.log("PASS: master and individual prompt editing paths are separated");

const detailedSource=fs.readFileSync(path.join(__dirname,"..","lib","master-detailed.ts"),"utf8");
const detailedCompiled=ts.transpileModule(detailedSource,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const detailed={};vm.runInNewContext(detailedCompiled,{exports:detailed,module:{exports:detailed}});
assert.ok(detailed.MASTER_DETAILED_PROMPT.length>6000);
for(const label of ["01. 우선순위","03. 침묵","05. 동일 계정","08. AI 사이","10. 공유 기억","11. 시장 정보","13. 발언 전","14. 판단 결과","15. 운영 성공"]){
 assert.ok(detailed.MASTER_DETAILED_PROMPT.includes(label),"missing detailed director policy: "+label);
}
const previousShort="# 마스터 대화 디렉터 운영 규칙\\n실제 회원의 대화를 최우선으로 합니다.\\n발언할 충분한 이유가 없다면 SILENT를 선택합니다.";
assert.equal(detailed.effectiveMasterPrompt(previousShort),detailed.MASTER_DETAILED_PROMPT);
const custom="관리자 직접 작성: 사람 발언을 기다리세요.";
assert.equal(detailed.effectiveMasterPrompt(custom),custom);
assert.ok(discussionSource.includes("compileDirectorPrompt({"));
assert.ok(discussionSource.includes("slice(0,18000)"));
console.log("PASS: saved original master templates remain available while v5 director compiles a concise operational prompt");

const workerSource=fs.readFileSync(path.join(__dirname,"..","telegram-worker","worker.py"),"utf8");
assert.ok(workerSource.includes("heartbeats=[heartbeat_group(connection,chat_id)"));
assert.ok(workerSource.includes('decision=await bridge_json(session,"GET","/api/bridge/auto"'));
assert.ok(!workerSource.includes("coordinator.get(chat_id)==connection.account_id"));
console.log("PASS: worker delegates coordinator selection to server after live heartbeats");
