// Structural continuity contract; no runtime or Foundry acceptance is implied.
export function workStateErrors({state,decisions,manifest,exists}) {
 const errors=[];
 const check=(ok,message)=>{if(!ok)errors.push(message);};
 const c=decisions?.crossChatContinuity20261202;
 const w=decisions?.acceleratedWorkBuild20261202;
 const s=state;
 const sha=v=>typeof v==="string"&&/^[0-9a-f]{40}$/.test(v);
 check(c?.status==="ACTIVE"&&c?.stateUpdatedWithFunctionalChanges===true,"continuity policy must be active");
 check(w?.status==="ACTIVE"&&w?.priority==="HIGH_THROUGHPUT_REUSE_FIRST","accelerated reuse-first policy must be active");
 check(s?.schemaVersion===1&&Number.isInteger(s?.checkpoint?.sequence)&&s.checkpoint.sequence>0,"invalid checkpoint schema/sequence");
 check(sha(s?.checkpoint?.baseCommit),"checkpoint base commit missing");
 check(s?.repository?.name===decisions?.repository&&s?.repository?.branch==="main"&&s?.repository?.systemId===manifest?.id,"wrong working repository or system");
 check(s?.release?.publicVersion===manifest?.version&&s?.release?.publicVersion===decisions?.releaseVersion,"public version mismatch");
 check(s?.donor?.repository===w?.donorRepository&&s?.donor?.commit===w?.donorCommit&&s?.donor?.commit===decisions?.donorMechanicsStrategy20261202?.referenceCommit,"donor pin mismatch");
 check(s?.policy?.decisionKey==="acceleratedWorkBuild20261202"&&s?.policy?.githubActions===w?.githubActions&&s?.policy?.originalWorldHn===w?.worldHn,"active Work safety policy mismatch");
 check(JSON.stringify(s?.sourceManifest)===JSON.stringify(decisions?.sources),"source manifest mismatch");
 const blocks=Array.isArray(s?.blocks)?s.blocks:[];
 check(JSON.stringify(blocks.map(b=>b.id))===JSON.stringify(["A","B","C","D","E","F","G","H"]),"missing or duplicate functional blocks");
 const statuses=new Set(["NOT_STARTED","IN_PROGRESS","PARTIAL","IMPLEMENTED_NOT_TESTED","BLOCKED","ACCEPTED"]);
 for(const b of blocks){
  check(statuses.has(b.status),"invalid block status: "+b.id);
  check(Array.isArray(b.pending)&&Array.isArray(b.evidence),"missing block evidence/pending: "+b.id);
  if(b.status==="ACCEPTED")check(b.pending?.length===0&&b.evidence?.length>0&&b.acceptance?.status==="PASS"&&typeof b.acceptance?.report==="string"&&exists(b.acceptance.report),"accepted block without acceptance evidence: "+b.id);
  for(const p of b.evidence||[])check(typeof p==="string"&&exists(p),"missing evidence: "+p);
 }
 const open=blocks.filter(b=>b.status!=="ACCEPTED");
 check(open.length===0?s?.next?.primaryBlock===null:open.some(b=>b.id===s?.next?.primaryBlock),"next must point to an unfinished block or null after all accepted");
 check(Array.isArray(s?.blockers)&&Array.isArray(s?.uncommittedArtifacts),"missing handoff blocker/artifact register");
 check(s?.lastAcceptance?.fullSessionAccepted!==true||(open.length===0&&s?.lastAcceptance?.foundry?.status==="PASS"),"full session claimed without all blocks and live acceptance");
 for(const p of [c?.entrypoint,c?.state,c?.handoff,c?.execution,c?.history,c?.validation,s?.lastAcceptance?.report,s?.content?.registry,s?.content?.assetGaps,s?.release?.publicManifest,s?.release?.publicZip,s?.donor?.usage])check(typeof p==="string"&&exists(p),"missing continuity path: "+p);
 return errors;
}
