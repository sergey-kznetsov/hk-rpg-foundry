import test from "node:test";
import assert from "node:assert/strict";
import {reviewStarterLoadout} from "../module/mechanics/starter-loadout-review.js";
import {wizardDraftPreview,wizardActorData} from "../module/mechanics/character-wizard-draft.js";
import {wizardStartPolicy} from "../module/mechanics/wizard-start-policy.js";
const item=(type,name,system={},id=name)=>({type,name,id,system,flags:{"hk-rpg":{contentId:id}}});
const weapon=item("weapon","Клык",{price:100,hands:2,weight:2,quality:1,attack:{damageBase:4,kind:"melee",range:1,weaponTypes:["fang"]}});
const shield=item("shield","Щит",{price:200,hands:1,weight:1,quality:3});
const hauler=item("trait","Жук-тягач",{traitRuleKey:"hauler",hunger:1,traitSpec:{sourceId:"trait-src-028",section:"attributes",costMode:"fixed"}});
const effective={stats:{pow:{value:3,half:0}},pools:{stam:{max:4},soul:{max:3}}};
const path=item("path","Клык",{category:"martial"},"path-fang");
const policy=wizardStartPolicy("campaign");
const codes=x=>x.findings.map(i=>i.code);
const review=x=>reviewStarterLoadout({primary:weapon,secondary:shield,path,policy,effective,carry:3,weight:3,...x});
test("ordinary two-handed weapon plus shield is flagged, not banned; prices and synergy visible",()=>{
 const p=review();assert(codes(p).includes("hands-conflict"));assert(codes(p).includes("expensive-option"));
 assert(codes(p).includes("fang-synergy"));assert(codes(p).includes("heavy-weapon"));assert.equal(p.knownEquipmentValue,300);
});
test("hauler or Might 5 permits ordinary one-hand grip, but never strict 2R+",()=>{
 assert(!codes(review({traits:[hauler]})).includes("hands-conflict"));
 assert(!codes(review({effective:{...effective,stats:{pow:{value:5}}}})).includes("hands-conflict"));
 const strict={...weapon,system:{...weapon.system,flags:{strictTwoHanded:true}}};
 assert(codes(review({primary:strict,traits:[hauler]})).includes("hands-conflict"));
});
test("extra arms and armless/one arm are reported without inventing their combination",()=>{
 const trait=key=>item("trait",key,{traitRuleKey:key});
 assert(!codes(review({traits:[trait("extra-arms")]})).includes("hands-conflict"));
 assert(codes(review({traits:[trait("armless")]})).includes("hands-conflict"));
 assert(codes(review({traits:[trait("one-arm"),trait("extra-arms")]})).includes("hands-review"));
});
test("no extra price ceiling in the book-medium mode; unknown assembled price remains null",()=>{
 const assembled={...weapon,system:{...weapon.system,price:null,flags:{scissorAssembled:true}}};
 const p=review({primary:assembled,policy:wizardStartPolicy("book-medium")});
 assert(!codes(p).includes("expensive-option"));assert(codes(p).includes("assembled-equipment"));assert.equal(p.knownEquipmentValue,null);
});
test("focus, art context, cost and unmet charm requirements are advisory",()=>{
 const focus=item("focus","Посох",{price:100,hands:2,quality:1});
 const art=item("art","Искусство",{cost:{stam:5},manualResolution:true,artRules:{activation:"normal",activationLabel:"Обычное",weaponAlternatives:["sling"],costMode:"fixed"}});
 const charm=item("charm","Амулет",{charmRules:{requirements:{mode:"any",minRank:1,paths:[{contentId:"path-other"}]}}});
 const p=review({primary:focus,technique:art,charms:[charm]});
 for(const c of ["focus-attunement","art-context","technique-cost","technique-manual","charm-path"])assert(codes(p).includes(c));
 assert(!codes(review({charms:[{...charm,system:{charmRules:{requirements:{mode:"any",minRank:1,paths:[{contentId:"path-fang"}]}}}}]})).includes("charm-path"));
});
test("invalid modifications and overload are reviewed with no mutation",()=>{
 const invalid={...weapon,system:{...weapon.system,modifications:["weapon-heavy","weapon-lightweight"]}};
 const before=JSON.stringify(invalid),p=review({primary:invalid,weight:4});
 assert(codes(p).includes("invalid-modifiers"));assert(codes(p).includes("load"));assert.equal(JSON.stringify(invalid),before);
});
const templates={small:{key:"small",size:"small",stats:{pow:2,grace:4,shell:3,insight:3},pools:{heart:6,stam:3,soul:3},meta:{speed:7,hungerStart:-1,hungerMax:15,fright:1,appeal:1.5}}};
const basic={name:"Жук",size:"small",startMode:"campaign",traits:[hauler.id],charms:[],path:path.id,primary:weapon.id,secondary:shield.id};
test("wizard uses actual trait-adjusted carrying capacity without changing base stats or policy",()=>{
 const heavy={...shield,system:{...shield.system,weight:3}};
 const catalog=[weapon,heavy,path,hauler],snapshot=JSON.stringify(catalog);
 const p=wizardDraftPreview(basic,templates,catalog);
 assert.equal(p.carry,3);assert.equal(p.carriedWeight,5);assert(p.valid,p.errors.join("; "));
 assert(codes(p.review).includes("load"));assert(codes(p.review).includes("expensive-option"));
 const data=wizardActorData(basic,templates,catalog,{makeId:()=>"0123456789ABCDEF"});
 assert.equal(data.system.stats.pow.value,2);assert.equal(data.system.currency.geo,100);assert.equal(data.items.length,4);
 assert.equal(JSON.stringify(catalog),snapshot);
 const noTrait=wizardDraftPreview({...basic,traits:[]},templates,catalog);assert(!noTrait.valid);
});
