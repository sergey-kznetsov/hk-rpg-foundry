import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planGroupInitiative,groupInitiativeFingerprint,initiativeTieRuleText} from "../module/mechanics/group-initiative.js";
const make=(id,{uuid=id,initiative=null,actorOwner=true,combatOwner=true,name=id}={})=>{
 const actor={uuid,isOwner:actorOwner,name};
 return {token:{id,actor},combatant:{id:"cmb-"+id,tokenId:id,actor,isOwner:combatOwner,initiative}};
};
test("only selected matching combatants are eligible, other combatants untouched",()=>{
 const a=make("a"),b=make("b"),other=make("other");
 const p=planGroupInitiative([a.token,b.token],[a.combatant,b.combatant,other.combatant]);
 assert.deepEqual(p.eligible.map(e=>e.tokenId),["a","b"]);
 assert.deepEqual(p.skipped,[]);assert.equal(other.combatant.initiative,null);
});
test("a previously rolled initiative including zero is never overwritten by default",()=>{
 const a=make("a",{initiative:0}),b=make("b",{initiative:11}),c=make("c");
 const p=planGroupInitiative([a.token,b.token,c.token],[a.combatant,b.combatant,c.combatant]);
 assert.deepEqual(p.eligible.map(e=>e.tokenId),["c"]);
 assert.deepEqual(p.skipped.map(x=>x.reason),["already-rolled","already-rolled"]);
});
test("explicit overwrite mode can reroll selected participants, including initiative zero",()=>{
 const a=make("a",{initiative:0}),b=make("b",{initiative:12});
 const p=planGroupInitiative([a.token,b.token],[a.combatant,b.combatant],{overwrite:true});
 assert.deepEqual(p.eligible.map(e=>e.previousInitiative),[0,12]);
});
test("no actor, mismatched actor, missing combatants and duplicate selection fail closed",()=>{
 const a=make("a"),b=make("b"),noActor={id:"bad",actor:null};
 const impostor={...b.combatant,actor:{uuid:"different"}};
 const p=planGroupInitiative([a.token,a.token,b.token,noActor,{id:"missing",actor:{uuid:"x",isOwner:true,name:"x"}}],
   [a.combatant,impostor]);
 assert.deepEqual(p.eligible.map(e=>e.tokenId),["a"]);
 assert.deepEqual(p.skipped.map(e=>e.reason),
  ["duplicate-or-missing-token","actor-mismatch","missing-actor","not-in-combat"]);
});
test("unowned tokens and combatants, even with correct token ID, are excluded",()=>{
 const a=make("a",{actorOwner:false}),b=make("b",{combatOwner:false});
 const p=planGroupInitiative([a.token,b.token],[a.combatant,b.combatant],{overwrite:true});
 assert.equal(p.eligible.length,0);
 assert.deepEqual(p.skipped.map(e=>e.reason),["not-owned","not-owned"]);
});
test("unlinked synthetic actors with exact combatant UUID are supported, same actor at two tokens remains distinct",()=>{
 const a=make("t1",{uuid:"Scene.s.Token.t1.Actor.shared"}),b=make("t2",{uuid:"Scene.s.Token.t2.Actor.shared"});
 const p=planGroupInitiative([a.token,b.token],[a.combatant,b.combatant]);
 assert.deepEqual(p.eligible.map(e=>e.actorUuid),[a.token.actor.uuid,b.token.actor.uuid]);
});
test("preflight fingerprint detects retarget, combatant, and initiative changes",()=>{
 const a=make("a"),b=make("b"),targets=[a.token,b.token];
 const prior=planGroupInitiative(targets,[a.combatant,b.combatant]);
 const original=groupInitiativeFingerprint(targets,prior);
 const changed=make("a",{initiative:9});
 assert.notEqual(original,groupInitiativeFingerprint(targets,
  planGroupInitiative(targets,[changed.combatant,b.combatant])));
 assert.notEqual(original,groupInitiativeFingerprint([b.token,a.token],
  planGroupInitiative([b.token,a.token],[a.combatant,b.combatant])));
});
test("the source tie priority is explicit without fabricated fractional initiative",()=>{
 assert.match(initiativeTieRuleText(),/жук игрока.*союзник.*враг/);
 assert.match(initiativeTieRuleText(),/Мастер/);
});
test("GM-only UI has separate explicit overwrite; existing initiative roll and dice UI remain",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const hk=read("module/hk.js"),ui=read("module/ui/token-panel.js");
 assert.match(hk,/async rollSelectedInitiatives\(/);
 assert.match(hk,/game\.user\?\.isGM/);
 assert.match(hk,/Dialog\.confirm\(/);
 assert.match(hk,/groupInitiativeFingerprint\(selected,plan\)/);
 assert.match(hk,/HK\.rollInitiative\(entry\.actor,\{/);
 assert.match(hk,/combatantOverride:current,combatOverride:combat/);
 assert.match(hk,/rollInitiative: \(actor, options\) => HK\.rollInitiative/);
 assert.match(ui,/Инициатива группы/);
 assert.match(ui,/Переброс группы/);
 assert.match(ui,/overwrite:true/);
});

test("MP03 native mouse box-selection refreshes group action and keeps it above inventory",()=>{
 const ui=readFileSync(new URL("../module/ui/token-panel.js",import.meta.url),"utf8");
 assert.match(ui,/function groupButtons\(count\)/);
 assert.match(ui,/groupInitiativeVisible=game\.user\?\.isGM===true&&controlled\.length>=2/);
 assert.match(ui,/if\(!selected\)\{\s*if\(!groupInitiativeVisible\)return;[\s\S]*?bindGroupButtons\(html\)/);
 assert.match(ui,/\$\{groupInitiativeVisible\?groupButtons\(controlled\.length\):""\}/);
 assert.match(ui,/queueMicrotask\(\(\)=>\{/);
 assert.match(ui,/Hooks\.on\("controlToken", refreshAfterSelection\)/);
 assert.match(ui,/Hooks\.on\("deleteToken", refreshAfterSelection\)/);
 assert.match(ui,/hk-panel-group-initiative/);
 assert.match(ui,/hk-panel-group-init-overwrite/);
 assert.match(ui,/HK\.rollSelectedInitiatives\(\{overwrite:false\}\)/);
 assert.match(ui,/HK\.rollSelectedInitiatives\(\{overwrite:true\}\)/);
});
