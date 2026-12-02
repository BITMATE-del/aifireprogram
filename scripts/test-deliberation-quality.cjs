const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const ts=require("typescript");
function load(file,imports={}){
 const src=fs.readFileSync(path.join(__dirname,"..",file),"utf8");
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exported={};
 vm.runInNewContext(js,{exports:exported,module:{exports:exported},require:(id)=>{if(!(id in imports))throw Error("Import not mocked: "+id);return imports[id]},console},{filename:file});
 return exported;
}
const voices=load("lib/persona-voice-fingerprint.ts");
const corpus=load("lib/conversation-corpus-profile.ts");
const quality=load("lib/dialogue-quality.ts",{"./persona-voice-fingerprint":voices,"./conversation-corpus-profile":corpus});
const motives=load("lib/persona-deliberation.ts");
let passed=0;
function check(title,fn){fn();passed++;console.log("PASS",title)}
const personas=[
 {accountId:"a1",name:"질문형",participationRole:"member",frequency:"active",prompt:"호기심 많고 질문하는 성향",interests:"두산퓨얼셀,수소"},
 {accountId:"a2",name:"조용한 편",participationRole:"member",frequency:"quiet",prompt:"조용하고 관망하는 사람",interests:"배당"},
 {accountId:"a3",name:"신중형",participationRole:"member",frequency:"balanced",prompt:"손절이나 위험을 경계하는 신중한 사람",interests:"두산퓨얼셀"},
 {accountId:"a4",name:"따뜻한 편",participationRole:"member",frequency:"balanced",prompt:"친근하고 다정한 공감형",interests:"시장"},
 {accountId:"a5",name:"담백형",participationRole:"member",frequency:"active",prompt:"담백한 현실적 성향",interests:"수급,거래량"},
 {accountId:"a6",name:"관찰형",participationRole:"observer",frequency:"active",prompt:"차트를 관찰",interests:"두산퓨얼셀"}
];
const topic="지난주 두산퓨얼셀은 움직임이 있었는데 거래량을 더 지켜봐야겠네요";
const calls=()=>motives.deliberateForPersonas({personas,source:topic,history:[],followUp:false,conversationStep:1,
 priorMessages:[{accountId:"a1",text:"삼성전자는 아직 봐야겠어요"}]});
check("distinct account reaction objectives, not one shared global persona",()=>{
 const proposals=calls();
 assert.equal(proposals.length,6);
 assert.equal(new Set(proposals.map(x=>x.accountId)).size,6);
 assert.ok(new Set(proposals.map(x=>x.motive)).size>=4);
 assert.equal(proposals[0].motive,"ASK");
 assert.equal(proposals[1].motive,"LISTEN");
 assert.equal(proposals[2].motive,"CONDITION");
 assert.equal(proposals[3].motive,"ACKNOWLEDGE");
 assert.equal(proposals[5].priority,0);
 assert.equal(proposals[5].target,"NONE");
});
check("a quiet persona differs from an active persona and results are stable",()=>{
 const a=calls(),b=calls();
 assert.equal(a[0].priority,b[0].priority);
 assert.equal(a[0].motive,b[0].motive);
 assert.ok(a[0].priority>a[1].priority);
});
check("recent speaker cannot respond twice in a row",()=>{
 const plan=motives.deliberateForPersonas({personas,source:topic,history:[],
  lastAiTurn:{speakerAccountId:"a1",text:"오늘은 유난히 움직였네요"},followUp:true,conversationStep:2});
 assert.equal(plan[0].priority,0);
 assert.equal(plan[0].target,"NONE");
 assert.equal(plan[2].target,"PREVIOUS_PARTICIPANT");
});
check("independent proposals retain stable short IDs without leaking other account prompts",()=>{
 const a=calls(),compact=motives.compactReactionProposals(a,personas);
 assert.equal(compact[0].speakerId,"P1");
 assert.equal(compact[5].speakerId,"P6");
 assert.ok(compact.every(x=>x.priority>=0&&x.priority<=100));
});
check("natural short contextual exchange can pass without filler",()=>{
 const result=quality.assessMessageQuality({
  text:"두산퓨얼셀 거래량이 생각보다 적은가요?",
  topic,followUp:false,role:"member",recentTexts:[]});
 assert.equal(result.pass,true);
 assert.equal(result.contextConnected,true);
});
check("reply to peer can refer conversationally without repeating ticker",()=>{
 const result=quality.assessMessageQuality({
  text:"그건 저도 궁금했어요 ㅎㅎ",topic,
  previousAiText:"오늘 거래량이 좀 애매하네요",
  followUp:true,role:"member",recentTexts:[]});
 assert.equal(result.pass,true);
 assert.equal(result.contextConnected,true);
});
check("duplicate and empty agreement are not accepted as substantial replies",()=>{
 const duplicate=quality.assessMessageQuality({text:"두산퓨얼셀은 오늘 좀 움직였네요",
  topic,followUp:true,previousAiText:"두산퓨얼셀은 오늘 좀 움직였네요",role:"member",
  recentTexts:["두산퓨얼셀은 오늘 좀 움직였네요"]});
 assert.equal(duplicate.pass,false);
 const filler=quality.assessMessageQuality({text:"맞아요",topic,followUp:true,previousAiText:"두산퓨얼셀 움직임이 신기해요",role:"member",recentTexts:[]});
 assert.equal(filler.pass,false);
});
check("do not manufacture personal trading activity, profit or expert lectures",()=>{
 const example={topic,followUp:false,role:"member",recentTexts:[]};
 assert.equal(quality.assessMessageQuality({...example,text:"저도 어제 매수했어요 수익났네요"}).pass,false);
 assert.equal(quality.assessMessageQuality({...example,text:"확정 수익 보장됩니다"}).pass,false);
 assert.equal(quality.assessMessageQuality({...example,text:"결론적으로 투자 판단에 있어 이 흐름이 중요합니다"}).pass,false);
});
check("formal endings are not automatically banned",()=>{
 const q=quality.assessMessageQuality({text:"두산퓨얼셀 확인했습니다",topic,followUp:false,role:"member",recentTexts:[]});
 assert.equal(q.pass,true);
});
check("batch QA returns coverage metrics",()=>{
 const arr=["두산퓨얼셀 거래량이 궁금하네요","그건 저도 궁금했어요","맞아요"].map((text,i)=>quality.assessMessageQuality({
  text,topic,followUp:i>0,previousAiText:"두산퓨얼셀 거래량이 궁금하네요",role:"member",recentTexts:[]}));
 const stats=quality.aggregateQuality(arr);
 assert.equal(stats.count,3);
 assert.ok(stats.passRate>0&&stats.passRate<100);
 assert.ok(stats.contextRate>0);
});
check("production routes join independent response plans and quality check",()=>{
 const api=fs.readFileSync(path.join(__dirname,"..","app/api/discussion/route.ts"),"utf8");
 const bridge=fs.readFileSync(path.join(__dirname,"..","app/api/bridge/auto/route.ts"),"utf8");
 assert.ok(api.includes("const individualProposals=deliberateForPersonas("));
 assert.ok(api.includes("individualProposals:rankedIntentions"));
 assert.ok(api.includes("independentReaction:accountProposal.get(speaker.accountId)"));
 assert.ok(api.includes("const quality=assessMessageQuality("));
 assert.ok(api.includes("if(!quality.pass){rejectedQuality++;return [];}"));
 assert.ok(api.includes("quality:qualityReports[0]||null"));
 assert.ok(bridge.includes("source_type='auto'"));
});
console.log("Independent deliberation and quality tests:",passed,"passed");
