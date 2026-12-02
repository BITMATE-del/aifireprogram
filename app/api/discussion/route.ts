import {NextRequest,NextResponse} from "next/server";
import {effectiveAccountSecret} from "../../../lib/credential-vault";
import {modelRequestOptions,routedModel,recordModelCompletion} from "../../../lib/ai-model-routing";
import {checkAiBudget} from "../../../lib/ai-budget";
import {isAllowedGroup,bridgeDatabase} from "../../../lib/group-bridge";
import {workspaceKeyForChat,tenantOwnerForChat} from "../../../lib/tenant-workspace";
import {parseMasterPrompt} from "../../../lib/master-persona";
import {shouldReconsiderSilent} from "../../../lib/director-response-policy";
import {normalizeChatReply} from "../../../lib/chat-presentation";
import {isPresenterVoiceForMember} from "../../../lib/receiver-voice";
import {isFollowupRelation,followupIsSubstantive} from "../../../lib/followup-dialogue";
import {analyzeDialogue} from "../../../lib/telegram-dialogue-engine";
import {planConversationFlow} from "../../../lib/conversation-flow-planner";
import {assembleDialogueDirective} from "../../../lib/dialogue-orchestrator-v3";
import {peerSensitivityThreshold,shouldReconsiderPeerSilence} from "../../../lib/peer-continuation-policy";
import {voiceProfileFor,personaVoicePrompt,voiceCollision,endingMarker,endingRegister} from "../../../lib/persona-voice-fingerprint";
import {classifyChatMoment} from "../../../lib/conversation-moment";
import {shouldConsiderSocialReply,shouldReconsiderSocialSilence} from "../../../lib/social-reaction-policy";
import {deliberateForPersonas,compactReactionProposals} from "../../../lib/persona-deliberation";
import {assessMessageQuality} from "../../../lib/dialogue-quality";
import {analyzeRelationship} from "../../../lib/conversation-relationships";
import {compileDirectorPrompt,compileVoicePrompt} from "../../../lib/prompt-compiler-v5";
import {classifyConversationEvent,shouldReconsiderEventSilence,eventReconsiderationInstruction} from "../../../lib/conversation-event-policy";
import {normalizeConversationSettings,DEFAULT_CONVERSATION_SETTINGS,sensitivityMinScore} from "../../../lib/conversation-settings";
export const runtime="nodejs";
type Persona={id:string;name:string;role:string;style:string;risk:number;accountId:string;participationRole:"member"|"expert"|"observer";frequency:"quiet"|"balanced"|"active";responseMode:"reactive"|"balanced"|"independent";interests:string;prompt:string};
type Turn={speakerId:string;speaker:string;text:string};
function str(v:unknown,max=500){return typeof v==="string"?v.trim().slice(0,max):""}
function personasOf(v:unknown):Persona[]{if(!Array.isArray(v))return [];return v.slice(0,100).filter(p=>p&&typeof p==="object"&&typeof p.id==="string"&&typeof p.name==="string").map(p=>({id:str(p.id,200),name:str(p.name,60),role:str(p.role,120),style:str(p.style,1200),risk:typeof p.risk==="number"?Math.max(0,Math.min(100,p.risk)):50,accountId:str(p.accountId,120),participationRole:p.participationRole==="expert"?"expert":p.participationRole==="observer"?"observer":"member",frequency:p.frequency==="quiet"?"quiet":p.frequency==="active"?"active":"balanced",responseMode:p.responseMode==="reactive"?"reactive":p.responseMode==="independent"?"independent":"balanced",interests:str(p.interests,250),prompt:str(p.prompt,4000)}));}
export async function POST(req:NextRequest){
 try{
  const contentLength=Number(req.headers.get("content-length")||0);
  if(contentLength>80000)return NextResponse.json({error:"요청 용량이 너무 큽니다."},{status:413});
  const input=await req.json();
  if(JSON.stringify(input).length>80000)return NextResponse.json({error:"요청 용량이 너무 큽니다."},{status:413});
  const topic=str(input?.topic,1200),human=str(input?.humanMessage,1200),people=personasOf(input?.personas);
  let history:{speaker:string;text:string}[]=Array.isArray(input?.history)?input.history.slice(-16).map((v:unknown)=>{const x=v as {speaker?:unknown;text?:unknown};return {speaker:str(x?.speaker,60),text:str(x?.text,600)}}):[];
  const directorMode=input?.director===true;
  let communityStyleNotes="";
  let runtimeSettings=DEFAULT_CONVERSATION_SETTINGS;
  const followUp=directorMode&&input?.followUp===true;
  const conversationStep=Math.min(8,Math.max(1,Number(input?.conversationStep)||1));
  const groupId=str(input?.groupId,120);
  const inboxMessageId=str(input?.inboxMessageId,40);
  const isDirectQuestion=Boolean(human)&&(/[?？]/.test(human)||/(까요|나요|습니까|어떻게|왜|의견|궁금|알려|어떤가요|괜찮을까요)/.test(human));
  if(groupId && await isAllowedGroup(groupId)){
   try{
    const db=await bridgeDatabase();
    const savedSettings=await db.query("SELECT conversation_settings FROM moment_auto_groups WHERE chat_id=$1",[groupId]).catch(()=>({rows:[]}));
    runtimeSettings=normalizeConversationSettings(savedSettings.rows[0]?.conversation_settings);
    // Source operator instructions from PostgreSQL, never from an unauthenticated request.
    const savedPrompt=await db.query("SELECT content->>'conversationPrompt' AS prompt FROM moment_workspace_state WHERE id=$1",[await workspaceKeyForChat(groupId)]);
    const saved=typeof savedPrompt.rows[0]?.prompt==="string"?savedPrompt.rows[0].prompt:"";
    if(saved){
     // Legacy combined prompts are supported; new master prompts contain only common rules.
     const compiled=saved.includes("[계정:")?parseMasterPrompt(saved):null;
     communityStyleNotes=(compiled&&compiled.profiles.length?compiled.rules:saved).slice(0,18000);
    }
    // Interleave real member messages and previously sent AI messages in Telegram
    // order so the next response can continue the actual group conversation.
    const recent=await db.query(`WITH current_msg AS (
      SELECT CASE WHEN $3::boolean THEN 9223372036854775807::bigint ELSE message_id END AS message_id
       FROM moment_group_inbox WHERE chat_id=$1 AND id=$2::bigint
     ), dialog AS (
      SELECT sender_name AS speaker,body AS text,message_id AS tid
       FROM moment_group_inbox WHERE chat_id=$1 AND message_id<
       COALESCE((SELECT message_id FROM current_msg),9223372036854775807)
      UNION ALL
      SELECT account_id AS speaker,body AS text,sent_message_id AS tid
       FROM moment_group_outbox WHERE chat_id=$1 AND status='sent'
       AND sent_message_id IS NOT NULL AND sent_message_id<
       COALESCE((SELECT message_id FROM current_msg),9223372036854775807)
     ) SELECT speaker,text FROM (SELECT speaker,text,tid FROM dialog ORDER BY tid DESC LIMIT 20) x ORDER BY tid ASC`,
      [groupId,/^\d+$/.test(inboxMessageId)?inboxMessageId:"0",followUp]);
    if(recent.rowCount)history=recent.rows.map((r:{speaker:string;text:string})=>({speaker:str(r.speaker,60),text:str(r.text,600)}));
   }catch{ /* keep manual test available if the real inbox is not ready */ }
  }
  if(!groupId||!/^-?\d{1,20}$/.test(groupId)||!(await isAllowedGroup(groupId)))return NextResponse.json({error:"실제 연결이 허용된 텔레그램 그룹에서만 AI 대화가 가능합니다."},{status:403});
  if(!topic||people.length<1)return NextResponse.json({error:"실제 그룹 메시지와 배정된 AI 페르소나가 필요합니다."},{status:400});
  // The coordinator may not own an API key. Try the other permitted group
  // identities before failing; never disclose or log credential contents.
  const preferred=str(input?.credentialAccountId,120);
  const authorizedAccounts=[...new Set(people.map(p=>p.accountId).filter(Boolean))];
  const credentialCandidates=[...new Set([preferred,...authorizedAccounts].filter(id=>authorizedAccounts.includes(id)))];
  let key:string|null=null;
  let billedAccountId="";
  let overBudgetMessage="";
  for(const account of credentialCandidates){
   try{
    const credential=await effectiveAccountSecret(account,"openaiApiKey");
    if(!credential.value)continue;
    const budget=await checkAiBudget(account);
    if(!budget.ok){overBudgetMessage=budget.message||"API 사용 한도 초과";continue;}
    key=credential.value;
    billedAccountId=account;
    break;
   }catch{continue;}
  }
  if(!key&&!(await tenantOwnerForChat(groupId))){
   try{
    const shared=process.env.OPENAI_API_KEY||null;
    if(shared){
     const budget=await checkAiBudget("__server_default__");
     if(budget.ok){key=shared;billedAccountId="__server_default__";}
     else overBudgetMessage=budget.message||"API 사용 한도 초과";
    }
   }catch{}
  }
  if(!key)return NextResponse.json({error:overBudgetMessage||"활동 계정에서 사용 가능한 OpenAI API 키를 찾을 수 없습니다. 계정별 또는 공통 API 설정을 확인하세요.",code:"AI_CREDENTIAL_UNAVAILABLE"},{status:503});
  const speakers=people.filter(p=>p.participationRole!=="observer");
  if(!speakers.length)return NextResponse.json({error:"이 그룹의 모든 AI 계정이 관망 모드입니다. 최소 한 계정의 역할을 일반 참여자 또는 전문가로 변경하세요.",code:"NO_ACTIVE_SPEAKER"},{status:400});
  // Previously sent AI messages remain in the chat timeline for natural
  // follow-up, but cannot be counted as real members talking to one another.
  const aiSpeakerIds=new Set(people.map(p=>p.accountId).filter(Boolean));
  const realHumanHistory=history.filter(h=>!aiSpeakerIds.has(h.speaker));
  const dialogueAnalysis=analyzeDialogue(human||topic,realHumanHistory,false);
  const flowPlan=planConversationFlow({root:human||topic,history,lastAiTurn:followUp?input?.lastAiTurn:null,followUp});
  const dialogueDirective=assembleDialogueDirective(dialogueAnalysis,flowPlan,runtimeSettings,followUp);
  const chatMoment=classifyChatMoment(human||topic,history.slice(-2).map(x=>x.text).join(" "));
  const eventPlan=classifyConversationEvent(human||topic);
  // A financial success notice may merit one neutral social acknowledgement,
  // but automated multi-account congratulations would wrongly amplify an
  // unverified return as social proof.
  if(followUp&&eventPlan.kind==="UNVERIFIED_GAIN_NOTICE"){
   return NextResponse.json({mode:"ai",turns:[],decision:"silent",reason:"UNVERIFIED_GAIN_NO_FOLLOWUP",
    decisionReason:"수익 인증을 검증할 수 없어 여러 AI의 연속 축하나 성공담 확산을 제한했습니다.",
    flowPhase:flowPlan.phase,flowTarget:flowPlan.target,memorySummary:""},
    {headers:{"Cache-Control":"no-store"}});
  }
  const socialReplyEligible=shouldConsiderSocialReply({sensitivityLevel:runtimeSettings.sensitivityLevel,followUp,kind:dialogueAnalysis.kind,moment:chatMoment,message:human||topic})||(!followUp&&runtimeSettings.sensitivityLevel<=5&&eventPlan.socialEngagement);
  // An explicit sign-off is not a market analysis requiring a synthetic
  // farewell. Respect genuine questions by classifying them before closing.
  if(directorMode&&dialogueDirective.priority==="LISTEN"&&!dialogueAnalysis.hasUnansweredQuestion&&!socialReplyEligible){
   return NextResponse.json({mode:"ai",turns:[],decision:"silent",reason:"FLOW_CLOSED",
    flowPhase:flowPlan.phase,flowTarget:flowPlan.target,
    decisionReason:"발제자가 대화를 명확히 마무리해 후속 발언을 생성하지 않았습니다.",
    memorySummary:""},{headers:{"Cache-Control":"no-store"}});
  }

  const voices=speakers.map(p=>voiceProfileFor(p));
  const roster=speakers.map((p,i)=>({speakerId:"P"+(i+1),name:p.name,role:p.role,style:p.style,risk:p.risk,
    participationRole:p.participationRole,frequency:p.frequency,responseMode:p.responseMode,interests:p.interests,personalPrompt:p.prompt,voiceGuidance:personaVoicePrompt(p,voices[i]),activity:p.participationRole==="expert"?"정보가 꼭 필요할 때만":"대화 가치가 있을 때만"}));
  const idFromSlot=new Map(roster.map((p,i)=>[p.speakerId,speakers[i]]));
  const individualProposals=deliberateForPersonas({
   personas:speakers,source:human||topic,history,lastAiTurn:followUp?input?.lastAiTurn:null,
   followUp,conversationStep,
   priorMessages:Array.isArray(input?.accountPriorMessages)?input.accountPriorMessages.slice(0,20):[]
  });
  const accountProposal=new Map(individualProposals.map(p=>[p.accountId,p]));
  const rankedIntentions=compactReactionProposals(individualProposals,speakers);
  const relationshipPlan=analyzeRelationship({previousText:followUp?str(input?.lastAiTurn?.text,600):"",followUp,history});
  // Lean v5: Sol receives selection context, not every persona's full voice
  // prompt. Raw operator preferences remain stored and are only included once.
  const directorRoster=roster.map(p=>({
   speakerId:p.speakerId,name:p.name,role:p.role,participationRole:p.participationRole,
   frequency:p.frequency,responseMode:p.responseMode,interests:p.interests,risk:p.risk
  }));
  const description=compileDirectorPrompt({
   operatorText:communityStyleNotes,
   sensitivity:runtimeSettings.sensitivityLevel,
   minimumTarget:runtimeSettings.minReplies,maxTurns:runtimeSettings.maxReplies,
   followUp,activeHumanConversation:dialogueAnalysis.memberConversationActive,
   socialEligible:socialReplyEligible,riskMessage:dialogueAnalysis.kind==="risk",
   flowPhase:flowPlan.phase,relationshipState:relationshipPlan.state,
   relationshipHint:relationshipPlan.reason,allowedRelations:relationshipPlan.allowed,
   isQuestion:isDirectQuestion,eventKind:eventPlan.kind,eventGuidance:eventPlan.guidance,unverifiedClaim:eventPlan.requiresVerification
  });
  const response=await fetch("https://api.openai.com/v1/chat/completions",{
    method:"POST",
    headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({
      ...modelRequestOptions("director",3200),
      messages:[{role:"system",content:description},{role:"user",content:JSON.stringify({topic,humanMessage:human,dialogueAnalysis,flowPlan,dialogueDirective,isDirectQuestion,personas:directorRoster,history,directorMode,followUp,conversationStep,lastAiTurn:followUp?input?.lastAiTurn:null,individualProposals:rankedIntentions,relationshipPlan,
        groupMemory:str(input?.groupMemory,600),
        accountPriorMessages:Array.isArray(input?.accountPriorMessages)?input.accountPriorMessages.slice(0,16):[],
        marketData:"실시간 시세 미연동"})}]
    }),
    signal:AbortSignal.timeout(30000),cache:"no-store"
  });
  if(!response.ok)return NextResponse.json({error:response.status===429?"AI API 요청 한도에 도달했습니다.":"AI 모델 호출에 실패했습니다. 서버 모델 및 API 설정을 확인하세요.",status:response.status},{status:502});
  const result=await response.json();
  await recordModelCompletion(result,{accountId:billedAccountId||"__server_default__",groupId,requestedModel:routedModel("director")});

  let parsed:{decision?:unknown;relevanceScore?:unknown;reason?:unknown;followupRelation?:unknown;memorySummary?:unknown;turns?:{speakerId?:unknown;text?:unknown;intent?:unknown}[]};
  try{parsed=JSON.parse(result?.choices?.[0]?.message?.content||"{}")}catch{return NextResponse.json({error:"AI 응답 형식을 해석할 수 없습니다."},{status:502});}
  // The initial model regularly returns DIRECTOR_SILENT to substantive expert
  // briefings despite sensitivity 1-3. Perform one targeted SECOND evaluation,
  // never an automatic message, and retain the same safety and dedup filters.
  const reconsiderEvent=shouldReconsiderEventSilence({plan:eventPlan,followUp,director:directorMode,sensitivityLevel:runtimeSettings.sensitivityLevel,
   decision:parsed.decision,turnCount:Array.isArray(parsed.turns)?parsed.turns.length:0,message:human||topic});
  const reconsiderSocial=directorMode&&shouldReconsiderSocialSilence({
    sensitivityLevel:runtimeSettings.sensitivityLevel,followUp,isSocial:socialReplyEligible,
    decision:parsed.decision,turnCount:Array.isArray(parsed.turns)?parsed.turns.length:0
  });
  if(shouldReconsiderSilent({director:directorMode,followUp,
    sensitivityLevel:runtimeSettings.sensitivityLevel,message:human||topic,
    firstDecision:parsed.decision,firstTurns:Array.isArray(parsed.turns)?parsed.turns.length:0})||reconsiderSocial||reconsiderEvent){
   try{
    const second=await fetch("https://api.openai.com/v1/chat/completions",{
     method:"POST",
     headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
     body:JSON.stringify({
      ...modelRequestOptions("director",1800),
      messages:[{role:"system",content:description+"\\n"+(reconsiderEvent?eventReconsiderationInstruction(eventPlan):reconsiderSocial?"[인사·마무리 재검토] 새로운 시장 분석이 없더라도 한 계정이 실제 메시지에 한 번 짧게 인사하거나 공감할 가치가 있는지 판단하세요. 기존 사람들의 인사가 충분하면 침묵하고 AI끼리 줄줄이 칭찬을 이어가지 마세요.":"[시장 브리핑 재검토] 앞선 판단이 silent였습니다. 새로운 사실이나 투자 경험을 지어내지 않고 구체적으로 반응할 가치가 있는지 판단하세요. 중복·과잉 반응은 침묵하세요.")+" JSON decision,relevanceScore,reason,turns를 반환합니다."},
       {role:"user",content:JSON.stringify({
        topic,humanMessage:human,dialogueAnalysis,flowPlan,dialogueDirective,personas:directorRoster,history,individualProposals:rankedIntentions,
        groupMemory:str(input?.groupMemory,600),accountPriorMessages:Array.isArray(input?.accountPriorMessages)?input.accountPriorMessages.slice(0,16):[],
        followUp:false,marketData:"실시간 시세 미연동",
        request:reconsiderEvent?"이번 "+eventPlan.kind+" 글에 한 계정이 짧고 맥락 있는 반응을 할 가치가 있는가? 미확인 수익 숫자를 인증하지 마세요.":reconsiderSocial?"실제 인사·마무리 메시지에 자연스러운 한 명의 짧은 응답이 필요한가?":"주어진 시장 메시지에 새로운 사실을 꾸미지 않고 구체적으로 반응할 가치가 있는가?"
       })}]
     }),signal:AbortSignal.timeout(18000),cache:"no-store"
    });
    if(second.ok){
     const secondResult=await second.json();
     const next=JSON.parse(secondResult?.choices?.[0]?.message?.content||"{}");
     if(next&&next.decision==="reply"&&Array.isArray(next.turns)&&next.turns.length){
      parsed=next;
      console.info("AI director reconsideration produced a candidate",{groupId,level:runtimeSettings.sensitivityLevel});
     }else console.info("AI director reconsideration remained silent",{groupId});
     await recordModelCompletion(secondResult,{accountId:billedAccountId||"__server_default__",groupId,requestedModel:routedModel("director")});
    }else console.warn("AI director reconsideration API returned non-200",{groupId,status:second.status});
   }catch(error){console.warn("AI director reconsideration failed",{groupId,error:error instanceof Error?error.name:"unknown"});}
  }
  // A second real conversation turn needs a different evaluation than an
  // original market briefing. One bounded second pass, never a forced message.
  if(shouldReconsiderPeerSilence({
    followUp,allowFollowups:runtimeSettings.allowFollowups,conversationStep,
    maxReplies:runtimeSettings.maxReplies,sensitivityLevel:runtimeSettings.sensitivityLevel,
    lastAiText:str(input?.lastAiTurn?.text,600),decision:parsed.decision,
    turnCount:Array.isArray(parsed.turns)?parsed.turns.length:0
  })){
   try{
    const peerSecond=await fetch("https://api.openai.com/v1/chat/completions",{
     method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
     body:JSON.stringify({
      ...modelRequestOptions("director",1600),
      messages:[
       {role:"system",content:description+"\n[후속 대화 1회 재평가] 첫 판단은 silent였습니다. 원문 전체를 다시 분석하는 대신 마지막으로 말한 참여자(lastAiTurn)의 구체적인 생각을 기준으로, 다른 인물 한 명이 호응·짧은 질문·근거 있는 다른 관점을 낼 이유가 있는지 판단하세요. 사람 대화가 시작됐거나 발언이 부자연스럽다면 계속 silent. '네', '맞아요'만 반복하지 마세요. JSON decision,relevanceScore,reason,followupRelation,turns를 반환하세요."},
       {role:"user",content:JSON.stringify({topic,humanMessage:human,history,personas:directorRoster,
         lastAiTurn:input?.lastAiTurn,conversationStep,followUp:true,individualProposals:rankedIntentions,
         relationOptions:["SOURCE_REPLY","PEER_ACK","PEER_QUESTION","PEER_ANSWER","PEER_DIFFERENT_VIEW"],
         request:"앞선 참여자 발언에 실제로 이어지는 자연스러운 한마디가 있는가?"})}
      ]
     }),signal:AbortSignal.timeout(18000),cache:"no-store"
    });
    if(peerSecond.ok){
     const reconsidered=await peerSecond.json();
     const candidate=JSON.parse(reconsidered?.choices?.[0]?.message?.content||"{}");
     if(candidate?.decision==="reply"&&Array.isArray(candidate.turns)&&candidate.turns.length){
      parsed=candidate;
      console.info("Peer dialogue reconsideration selected reply",{groupId,conversationStep});
     }else console.info("Peer dialogue reconsideration confirmed silence",{groupId,conversationStep});
     await recordModelCompletion(reconsidered,{accountId:billedAccountId||"__server_default__",groupId,requestedModel:routedModel("director")});
    }
   }catch(error){console.warn("Peer dialogue reconsideration failed",{groupId,error:error instanceof Error?error.name:"unknown"});}
  }
  const normalize=(v:string)=>v.toLowerCase().replace(/[\s\p{P}\p{S}]/gu,"");
  const seen=new Set(history.slice(-20).map(x=>normalize(x.text)));
  // Filter highly similar boilerplate, not just identical wording.
  const grams=(v:string)=>{const n=normalize(v);return new Set(Array.from({length:Math.max(0,n.length-2)},(_,i)=>n.slice(i,i+3)))};
  const similarity=(a:string,b:string)=>{
    const x=grams(a),y=grams(b);
    if(x.size<5||y.size<5)return 0;
    let intersect=0;for(const g of x)if(y.has(g))intersect++;
    return intersect/Math.max(1,Math.min(x.size,y.size));
  };
  const recentTexts=history.slice(-14).map(x=>x.text);
  const decodeSpeaker=(raw:unknown):Persona|undefined=>{
    const label=str(raw,220).trim();
    if(!label)return speakers.length===1?speakers[0]:undefined;
    const normalized=label.replace(/^[#"'\s]+|[#"'\s]+$/g,"").toUpperCase();
    // Models sometimes write "P1", "p1", "1", or "speaker_P1".
    const simple=/^(?:SPEAKER[_\s-]*)?P?0*(\d{1,3})$/.exec(normalized);
    if(simple){
      const index=Number(simple[1])-1;
      if(index>=0&&index<speakers.length)return speakers[index];
    }
    const exact=roster.findIndex((p,i)=>p.speakerId===normalized||speakers[i].id===label);
    if(exact>=0)return speakers[exact];
    const names=speakers.filter(p=>p.name===label||normalize(p.name)===normalize(label));
    if(names.length===1)return names[0];
    const accounts=speakers.filter(p=>p.accountId===label);
    if(accounts.length===1)return accounts[0];
    // A single non-observer account is unambiguous even when the model uses
    // its visible nickname instead of an ID. Never guess for multiple accounts.
    return speakers.length===1?speakers[0]:undefined;
  };
  // Sol chooses whether and who. Luna authors the final voice for that
  // exact account. Existing output validation and anti-duplication still run.
  if(parsed.decision!=="silent"&&Array.isArray(parsed.turns)&&parsed.turns.length){
   const selected=parsed.turns.slice(0,directorMode?1:3);
   const voiced=[] as NonNullable<typeof parsed.turns>;
   for(const turn of selected){
    const speaker=decodeSpeaker(turn?.speakerId);
    if(!speaker){voiced.push(turn);continue;}
    const voice=voiceProfileFor(speaker);
    let lunaReply:Response;
    try{
     lunaReply=await fetch("https://api.openai.com/v1/chat/completions",{
      method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({
       ...modelRequestOptions("chat",850),
       messages:[
        {role:"system",content:compileVoicePrompt({
         name:speaker.name,role:speaker.participationRole,
         personalPrompt:speaker.prompt,voiceGuidance:personaVoicePrompt(speaker,voice),
         relationship:typeof parsed.followupRelation==="string"?parsed.followupRelation:null,
         situation:chatMoment,eventKind:eventPlan.kind,eventGuidance:eventPlan.guidance
        })},
        {role:"user",content:JSON.stringify({
         expertMessage:human||topic,history:history.slice(-12),
         previousAiTurn:followUp?input?.lastAiTurn:null,
         persona:{name:speaker.name,role:speaker.role,participationRole:speaker.participationRole,
          independentReaction:accountProposal.get(speaker.accountId)||null},
         directorDraft:turn.text,intent:turn.intent,conversationStep,
         followupRelation:parsed.followupRelation,relationshipPlan,flowPlan,chatMoment,eventPlan
        })}
       ]
      }),signal:AbortSignal.timeout(24000),cache:"no-store"
     });
    }catch(error){
     console.warn("Luna persona request unavailable",{groupId,reason:error instanceof Error?error.name:"unknown"});
     return NextResponse.json({error:"일반 대화 모델 호출 오류로 발언을 전송하지 않았습니다.",model:routedModel("chat")},{status:502});
    }
    if(!lunaReply.ok){
     console.warn("Luna persona non-200",{groupId,status:lunaReply.status});
     return NextResponse.json({error:"일반 대화 모델 오류로 발언을 전송하지 않았습니다.",status:lunaReply.status},{status:502});
    }
    const lunaResult=await lunaReply.json();
    await recordModelCompletion(lunaResult,{accountId:billedAccountId||"__server_default__",groupId,requestedModel:routedModel("chat")});
    let finalText="";
    try{
     const payload=JSON.parse(lunaResult?.choices?.[0]?.message?.content||"{}");
     if(typeof payload.text==="string")finalText=payload.text.trim();
    }catch{}
    voiced.push({...turn,text:finalText});
   }
   parsed={...parsed,turns:voiced};
  }
  let rejectedSpeaker=0,rejectedRepeat=0,rejectedEmpty=0,rejectedRole=0,rejectedQuality=0;
  const qualityReports:{score:number;pass:boolean;flags:string[];contextConnected:boolean;personaDistinct:boolean}[]=[];
  const rawTurns=directorMode&&parsed.decision==="silent"?[]:Array.isArray(parsed.turns)?parsed.turns:[];
  const polishedTurns=await Promise.all(rawTurns.slice(0,directorMode?1:3).map(async t=>{
    const item=t as {speakerId?:unknown;speaker?:unknown;name?:unknown;text?:unknown;message?:unknown;content?:unknown;intent?:unknown}|null;
    if(!item||typeof item!=="object")return t;
    const matching=decodeSpeaker(item.speakerId??item.speaker??item.name);
    if(!matching||matching.participationRole!=="member")return t;
    const original=str(item.text??item.message??item.content,700);
    const voice=voiceProfileFor(matching);
    const voiceIssue=voiceCollision(original,history.slice(-8).map(x=>x.text),false);
    if(!isPresenterVoiceForMember(original)&&!voiceIssue.collision)return t;

    // Recast an expert-style answer into a listener's short personal reaction.
    // Never send the original unsuitable prose on rewrite failure.
    try{
      const correction=await fetch("https://api.openai.com/v1/chat/completions",{
        method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
        body:JSON.stringify({
          ...modelRequestOptions("rewrite",600),
          messages:[
            {role:"system",content:[
              "당신은 전문가의 발제를 듣는 일반 투자 커뮤니티 AI 참여자입니다. 다른 사람을 가르치는 해설자나 전문가가 아닙니다.",
              "제공된 초안의 전문가적인 말투를 제거하고, 실제 들은 내용 중 딱 하나에 대해 자연스러운 한국어 존댓말 한 문장(대체로 10~45자)으로 반응하세요.",
              "지금 발언할 인물의 voiceGuidance를 따르고, 앞선 다른 계정과 같은 문장 종결 표현을 반복하지 마세요. 자연스러운 짧은 평서문·감탄문·질문 중 인물에 맞는 하나를 선택합니다.", 
              "직전 대화에서 ~다, ~습니다, ~했습니다가 반복된다면 같은 보고서체를 답습하지 말고 이 인물의 고유한 구어체 존댓말로 자연스럽게 바꿔주세요.",
              "격식체 자체는 금지하지 않습니다. 인물이 선호하면 유지하되 여러 참여자가 한 사람처럼 똑같이 말하는 현상을 줄입니다.",
              "일반 톡에서는 문장 끝 마침표(.)를 습관적으로 붙이지 마세요. 물음표·느낌표·말줄임표는 필요한 경우 유지합니다.",
              "개별 계정 성격을 유지하세요. 필요 없이 다른 투자자에게 행동을 지시하거나 기존 브리핑을 요약하지 않습니다.",
              "원문에서 확인할 수 없는 시세·수익·자기 거래·사적인 경험을 만들지 않습니다. AI 표시는 계정 및 그룹에서 유지하고, 평소 답변에 정체성을 반복 설명하지 않습니다.",
              "구체적인 의미 있는 반응이 불가능하면 빈 문자열을 반환하세요. 출력 JSON: {\"text\":\"...\"}"
            ].join("\\n")},
            {role:"user",content:JSON.stringify({expertMessage:human||topic,originalDraft:original,
              personaName:matching.name,personaPrompt:matching.prompt.slice(0,1500),
              voiceGuidance:personaVoicePrompt(matching,voice),lastEndings:history.slice(-6).map(x=>endingMarker(x.text)),lastRegisters:history.slice(-6).map(x=>endingRegister(x.text)),
              recentMessages:history.slice(-5),chatMoment,eventPlan})}
          ]
        }),signal:AbortSignal.timeout(12000),cache:"no-store"
      });
      if(correction.ok){
        const body=await correction.json();
        await recordModelCompletion(body,{accountId:billedAccountId||"__server_default__",groupId,requestedModel:routedModel("rewrite")});
        const result=JSON.parse(body?.choices?.[0]?.message?.content||"{}");
        const rewritten=typeof result?.text==="string"?result.text.trim():"";
        if(rewritten&&!isPresenterVoiceForMember(rewritten)&&!voiceCollision(rewritten,history.slice(-8).map(x=>x.text)).collision){
          return {...item,text:rewritten};
        }
      }
    }catch(error){
      console.warn("AI member voice correction failed",{kind:error instanceof Error?error.name:"unknown"});
    }
    return {...item,text:""};
  }));
  const turns:(Turn&{intent?:string})[]=polishedTurns.flatMap(t=>{
    if(!t||typeof t!=="object"){rejectedEmpty++;return [];}
    const reply=t as {speakerId?:unknown;speaker?:unknown;name?:unknown;text?:unknown;message?:unknown;content?:unknown;intent?:unknown};
    const matching=decodeSpeaker(reply.speakerId??reply.speaker??reply.name);
    if(!matching){rejectedSpeaker++;return [];}
    const message=normalizeChatReply(str(reply.text??reply.message??reply.content,700),matching.participationRole==="expert"?"expert":"member");
    if(!message){rejectedEmpty++;return [];}
    if(matching.participationRole==="member"&&isPresenterVoiceForMember(message)){rejectedRole++;return [];}
    if(matching.participationRole==="member"&&voiceCollision(message,history.slice(-8).map(x=>x.text)).collision){rejectedRole++;return [];}
    if(seen.has(normalize(message))||recentTexts.some(previous=>similarity(previous,message)>0.82)){
     rejectedRepeat++;return [];
    }
    // Don't publish rote introductions or unsupported certainty as "human-like" participation.
    if(directorMode&&(/^(?:종합적으로|결론적으로|요약하자면|투자 판단에 있어)/.test(message)||/무조건\s*(?:오릅니다|상승합니다)|수익(?:률)?\s*(?:보장|확정)/.test(message))){
     rejectedRepeat++;return [];
    }
    seen.add(normalize(message));
    const intent=str(reply.intent,40);
    const safeIntent=["INFORM","QUESTION","CLARIFY","AGREE_WITH_REASON","DISAGREE_WITH_REASON","ANSWER","ACKNOWLEDGE"].includes(intent)?intent:"ANSWER";
    const quality=assessMessageQuality({
     text:message,topic:human||topic,eventKind:eventPlan.kind,
     previousAiText:followUp?str(input?.lastAiTurn?.text,600):undefined,
     recentTexts,role:matching.participationRole==="expert"?"expert":"member",
     followUp,intent:safeIntent,motivation:accountProposal.get(matching.accountId)?.motive
    });
    qualityReports.push(quality);
    if(!quality.pass){rejectedQuality++;return [];}
    return [{speakerId:matching.id,speaker:matching.name,text:message,intent:safeIntent}];
  });
  const relevanceScore=typeof parsed.relevanceScore==="number"&&Number.isFinite(parsed.relevanceScore)
   ?Math.max(0,Math.min(100,Math.round(parsed.relevanceScore))):50;
  const rawThreshold=followUp?peerSensitivityThreshold(runtimeSettings.sensitivityLevel,sensitivityMinScore(runtimeSettings.sensitivityLevel)):sensitivityMinScore(runtimeSettings.sensitivityLevel);
  // Social/contextual value need not entail new market facts. Preserve the
  // sensitivity slider, but avoid an information-only threshold rejecting
  // genuine news reactions and neutral acknowledgements at levels 1–5.
  const effectiveThreshold=!followUp&&eventPlan.socialEngagement&&runtimeSettings.sensitivityLevel<=5
   ?Math.min(rawThreshold,sensitivityMinScore(Math.max(1,runtimeSettings.sensitivityLevel-2))):rawThreshold;
  if(directorMode&&turns.length&&relevanceScore<effectiveThreshold){
   const required=effectiveThreshold;
   return NextResponse.json({mode:"ai",flowPhase:flowPlan.phase,flowTarget:flowPlan.target,turns:[],decision:"silent",reason:"SENSITIVITY_FILTER",
    decisionReason:`반응 예민도 ${runtimeSettings.sensitivityLevel}단계: 대화 연결 가치 ${relevanceScore}점 / 기준 ${required}점으로 관망`,
    relevanceScore,memorySummary:str(parsed.memorySummary,500),
    notice:"설정한 예민도 기준에 따라 발언을 생략했습니다."},{headers:{"Cache-Control":"no-store"}});
  }
  if(!turns.length){
    const reason=directorMode&&parsed.decision==="silent"?"DIRECTOR_SILENT":rawTurns.length===0?"MODEL_NO_TURNS":rejectedSpeaker?"UNKNOWN_SPEAKER":rejectedRole?"MEMBER_PRESENTER_VOICE":rejectedRepeat?"DUPLICATE_TURNS":rejectedQuality?"LOW_DIALOGUE_QUALITY":"EMPTY_TURNS";
    const notice=reason==="DIRECTOR_SILENT"?"대화 디렉터가 이번 대화를 관망하기로 했습니다.":reason==="MODEL_NO_TURNS"
      ?"AI가 추가 발언이 필요하지 않다고 판단했습니다. 질문이라면 성격 설정이나 질문 내용을 확인해 주세요."
      :reason==="UNKNOWN_SPEAKER"?"AI가 답변을 생성했지만 발언자 식별에 실패했습니다. 다시 생성해 보세요."
      :reason==="MEMBER_PRESENTER_VOICE"?"일반 참여자 메시지가 전문가 해설문 형태라 제외됐습니다."
      :reason==="DUPLICATE_TURNS"?"생성된 반응이 이전 대화와 동일해 제외됐습니다."
      :reason==="LOW_DIALOGUE_QUALITY"?"발언의 역할·대화 연결성·반복 위험 평가에서 제외했습니다."
      :"AI가 빈 발언을 반환해 제외됐습니다.";
    console.info("AI discussion filtered", {reason,returned:rawTurns.length,rejectedSpeaker,rejectedRepeat,rejectedEmpty,rejectedRole,rejectedQuality,quality:qualityReports[0]||null});
    return NextResponse.json({mode:"ai",flowPhase:flowPlan.phase,flowTarget:flowPlan.target,turns:[],reason,decision:"silent",decisionReason:str(parsed.reason,180)||notice,relevanceScore,memorySummary:str(parsed.memorySummary,500),quality:qualityReports[0]||null,notice},{headers:{"Cache-Control":"no-store"}});
  }
  const followupRelation=followUp?(isFollowupRelation(parsed.followupRelation)?parsed.followupRelation:"SOURCE_REPLY"):null;
  if(followupRelation&&(!followupIsSubstantive(turns[0].text,followupRelation))){
    return NextResponse.json({mode:"ai",flowPhase:flowPlan.phase,flowTarget:flowPlan.target,turns:[],quality:qualityReports[0]||null,decision:"silent",reason:"EMPTY_FOLLOWUP",
     decisionReason:"실질적인 내용 없이 이어지는 후속 발언을 차단했습니다.",relevanceScore,
     memorySummary:str(parsed.memorySummary,500)},{headers:{"Cache-Control":"no-store"}});
  }
  return NextResponse.json({mode:"ai",flowPhase:flowPlan.phase,flowTarget:flowPlan.target,turns,followupRelation,quality:qualityReports[0]||null,decision:"reply",decisionReason:str(parsed.reason,180)||"유용한 후속 발언",relevanceScore,memorySummary:str(parsed.memorySummary,500),notice:"대화 흐름에 맞는 반응을 생성했습니다."},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"토론 생성 중 서버 오류가 발생했습니다."},{status:500})}
}
