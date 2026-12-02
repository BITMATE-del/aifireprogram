const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),ts=require("typescript");
const root=path.join(__dirname,"..");
function load(file,imports={}){
 const code=ts.transpileModule(fs.readFileSync(path.join(root,file),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exp={};vm.runInNewContext(code,{exports:exp,module:{exports:exp},require:id=>{if(id in imports)return imports[id];throw Error(id)}});
 return exp;
}
const corpus=load("lib/conversation-corpus-profile.ts");
const voice=load("lib/persona-voice-fingerprint.ts");
const quality=load("lib/dialogue-quality.ts",{"./persona-voice-fingerprint":voice,"./conversation-corpus-profile":corpus});
const master=load("lib/master-detailed.ts");
const prompts=load("lib/prompt-compiler-v5.ts",{"./master-detailed":master,"./conversation-corpus-profile":corpus});
let count=0;const check=(title,fn)=>{fn();count++;console.log("PASS",title)};
check("uploaded Telegram corpus priors encode verified message-length statistics",()=>{
 assert.equal(corpus.CORPUS_BEHAVIOR_PROFILE.memberMedianChars,12);
 assert.equal(corpus.CORPUS_BEHAVIOR_PROFILE.presenterMedianChars,58);
 assert.ok(corpus.conversationalLengthHint("member").includes("12자"));
});
check("human-like short response matches actual market and social contexts",()=>{
 const cases=[
 ["장 밀려요 ㅜㅜ","오후장 주가가 계속 약세네요","MARKET_VIEW"],
 ["ㅋㅋㅋㅋ 인정요","시장 흐름 보니 다들 걱정이네요","MARKET_VIEW"],
 ["수고하셨어요","오늘 하루 모두 고생 많았습니다","SOCIAL"],
 ["그러게요","오늘 시장 변동성이 너무 커요","MARKET_VIEW"]
 ];
 for(const [t,topic,kind] of cases){
  const result=quality.assessMessageQuality({text:t,topic,role:"member",followUp:false,eventKind:kind,recentTexts:[]});
  assert.equal(result.pass,true,t+" "+JSON.stringify(result));
  assert.equal(result.contextConnected,true,t);
 }
});
check("an isolated laugh cannot pass as an actual message",()=>{
 assert.equal(corpus.isBenignShortReaction("ㅋㅋㅋ","오늘 주가 흐름","MARKET_VIEW"),false);
});
check("exact repeats still cannot be sent regardless of context",()=>{
 const q=quality.assessMessageQuality({text:"장 밀려요 ㅜㅜ",topic:"오늘 장 하락세",role:"member",
  followUp:true,eventKind:"MARKET_VIEW",recentTexts:["장 밀려요 ㅜㅜ"],previousAiText:"주가가 밀리는군요"});
 assert.equal(q.pass,false);
 assert.ok(q.flags.includes("REPEATED_TEXT"));
});
check("source-derived short voice and actual peer continuation reach the model",()=>{
 const s=prompts.compileVoicePrompt({name:"관찰자",role:"member",personalPrompt:"",voiceGuidance:"짧게",relationship:"PEER_ACK",situation:"MARKET_REACTION"});
 assert.ok(s.includes("12자"));
 assert.ok(s.includes("3~40자"));
 const r=prompts.compileDirectorPrompt({operatorText:"",sensitivity:5,minimumTarget:3,maxTurns:4,followUp:true,activeHumanConversation:false,socialEligible:false,
  riskMessage:false,flowPhase:"DEVELOP",relationshipState:"OPEN_OPINION",relationshipHint:"직전 의견을 받음",allowedRelations:["PEER_ACK"],isQuestion:false,conversationStep:2});
 assert.ok(r.includes("반드시 새로운 시세 정보나 질문이 필요하지 않습니다"));
 assert.ok(r.includes("현재 차례는 2턴입니다"));
});
console.log("Telegram HTML source-backed conversation regression:",count,"passed");
