const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),ts=require("typescript");
const root=path.join(__dirname,"..");
function load(file,imports={}){
 const code=ts.transpileModule(fs.readFileSync(path.join(root,file),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
 }).outputText;
 const exp={};
 vm.runInNewContext(code,{exports:exp,module:{exports:exp},
  require:(id)=>{if(id in imports)return imports[id];throw Error("Unexpected import "+id)}});
 return exp;
}
const legacy=load("lib/master-detailed.ts");
const corpus=load("lib/conversation-corpus-profile.ts");
const compiler=load("lib/prompt-compiler-v5.ts",{"./master-detailed":legacy,"./conversation-corpus-profile":corpus});
let count=0;function check(title,fn){fn();console.log("PASS",title);count++}
const directorOpts={
 operatorText:"",sensitivity:2,maxTurns:4,minimumTarget:3,followUp:true,
 activeHumanConversation:false,socialEligible:false,riskMessage:false,
 flowPhase:"DEVELOP",relationshipState:"OPEN_QUESTION",
 relationshipHint:"직전 계정이 질문했고 아직 답이 없습니다",
 allowedRelations:["PEER_ANSWER","PEER_ACK"],isQuestion:false
};
check("old default boilerplate remains stored but is not re-sent",()=>{
 assert.equal(compiler.activeOperatorText(legacy.MASTER_DETAILED_PROMPT),"");
 const a=compiler.compileDirectorPrompt({...directorOpts,operatorText:legacy.MASTER_DETAILED_PROMPT});
 assert.ok(a.includes("중앙 디렉터"));
 assert.ok(!a.includes("━━━━━━━━"));
 assert.ok(!a.includes("15. 운영 성공 기준"));
 assert.ok(a.length<3500);
});
check("custom master prompt is preserved even when it contains template heading",()=>{
 const custom="# MOMENT 통합 AI 대화 프롬프트\n그룹별 특별관리: 이 메시지는 고객이 직접 저장한 내용입니다";
 assert.equal(compiler.activeOperatorText(custom),custom);
 assert.ok(compiler.compileDirectorPrompt({...directorOpts,operatorText:custom}).includes("그룹별 특별관리"));
 assert.equal(compiler.activeOperatorText("원하는 말투로 답해주세요"),"원하는 말투로 답해주세요");
});
check("Sol director only chooses speaker, relationship and turn—not the persona voice",()=>{
 const p=compiler.compileDirectorPrompt(directorOpts);
 assert.ok(p.includes("PEER_ANSWER"));
 assert.ok(p.includes("JSON 객체"));
 assert.ok(p.includes("최대 4회"));
 assert.ok(p.includes("개별 프롬프트의 성격을 조합하거나"));
 assert.ok(!p.includes("계정 이수진의 개인 지침"));
});
check("Luna speaker gets only selected account's user-authored persona instruction",()=>{
 const a=compiler.compileVoicePrompt({name:"이수진",role:"member",
  personalPrompt:"호기심이 많지만 질문은 실제 궁금한 경우에만 짧게",
  voiceGuidance:"짧은 존댓말을 주로 사용",relationship:"PEER_ANSWER",situation:"MARKET_REACTION"});
 assert.ok(a.includes("이수진"));
 assert.ok(a.includes("호기심이 많지만"));
 assert.ok(a.includes("PEER_ANSWER"));
 assert.ok(!a.includes("김태훈"));
 assert.ok(a.includes("마침표"));
 assert.ok(!a.includes("모든 응답을 ~해요로 끝내"));
});
check("expert and member voice policies are distinct",()=>{
 const x=compiler.compileVoicePrompt({name:"전문가",role:"expert",personalPrompt:"",
  voiceGuidance:"근거 기반 해설",relationship:null,situation:"MARKET_REACTION"});
 const y=compiler.compileVoicePrompt({name:"일반 참여",role:"member",personalPrompt:"",
  voiceGuidance:"짧은 말",relationship:"PEER_ACK",situation:"CASUAL"});
 assert.ok(x.includes("검증된 근거만"));
 assert.ok(y.includes("발제자처럼 강의하거나"));
});
check("live code never passes all accounts' full private prompts to Sol",()=>{
 const route=fs.readFileSync(path.join(root,"app/api/discussion/route.ts"),"utf8");
 assert.ok(route.includes("const directorRoster=roster.map("));
 assert.ok(route.includes("personas:directorRoster,history"));
 assert.ok(route.includes("compileDirectorPrompt({"));
 assert.ok(route.includes("compileVoicePrompt({"));
 assert.ok(route.includes("operatorText:communityStyleNotes"));
 assert.ok(!route.includes("MASTER_SYSTEM_RULES,"));
 assert.ok(!route.includes("description=["));
 assert.ok(!route.includes("const directorInstructions=directorMode?["));
 assert.ok(route.includes("const quality=assessMessageQuality("));
 assert.ok(route.includes("isPresenterVoiceForMember(message)"));
});
console.log("Role-separated v5 prompt tests:",count,"passed");
