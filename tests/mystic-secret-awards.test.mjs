import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isBookBloomPath,isBookBloomSecret,bloomSecretState,previewBloomSecretAward,
 planBloomSecretAward,buildBloomSpellItem,planBloomSecretCompletion,
 previewBloomSecretRecovery} from "../module/mechanics/mystic-secret-awards.js";
import {isStandaloneTechnique} from "../module/mechanics/technique-kind.js";
import {planPathAdvancement} from "../module/mechanics/path-advancement.js";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const rules=JSON.parse(read("data/rules-core.json")).items;
const registry=JSON.parse(read("data/content-registry.json")).records;
const spec=[
 ["spell-0001","Целебная Пыльца","self"],
 ["spell-0002","Запутывание","touch"],
 ["spell-0003","Заряд","close"]
];
const path=(name="Цветение",rank=1,pending=1)=>{
 const seed=rules.path.find(x=>x.name===name);
 return {id:"path-bloom",type:"path",name,system:{...structuredClone(seed.system),rank},
  flags:{"hk-rpg":{pathAdvancement:{pendingMysticSecrets:pending,waivedPoolRanks:0}}}};
};
const spell=(id,source=true)=>{
 const entry=registry.find(x=>x.id===id);
 const seed=rules.spell.find(x=>x.name===entry.name);
 const obj={id:"world-"+id,type:"spell",name:seed.name,
  system:structuredClone(seed.system),
  flags:{"hk-rpg":{contentId:id,sourceKey:entry.legacyKey,importedAt:source?"2026-12-01":null}},
  img:"icons/svg/item-bag.svg"};
 obj.toObject=()=>({id:obj.id,_id:obj.id,type:obj.type,name:obj.name,
  system:structuredClone(obj.system),flags:structuredClone(obj.flags),img:obj.img,
  folder:"world-folder",ownership:{default:0},sort:99});
 return obj;
};
const catalog=rules.spell.map((x,i)=>spell("spell-"+String(i+1).padStart(4,"0")));
const actor=(p,other=[])=>({id:"actor-1",items:[p,...other],system:{kind:"character"}});
const embeddedSpell=(src,p,id="embedded-1")=>{
 const obj=buildBloomSpellItem(src,p);
 return {...obj,id,_id:id};
};
const bloomIds=[...spec.map(x=>x[0]),...["Амрита","Дар цветения","Дружочек-Бутончик","Спокойствие","Симбиотическое семя"].map(name=>registry.find(r=>r.type==="spell"&&r.name===name).id)];
test("published Bloom IDs remain stable and all eight Secrets are available",()=>{
 assert.equal(rules.spell.length,61);
 assert.deepEqual(spec.map(([id,name,range])=>[id,spell(id).name,spell(id).system.range]),spec);
 for(const [id,name]of spec){
  const item=spell(id);
  assert.equal(isBookBloomSecret(item),true,name);
  assert.equal(isStandaloneTechnique(item),true);
  assert.match(item.system.sourceLocator,/57–58, 67/);
  assert.equal(registry.find(x=>x.id===id).state,"PARTIAL");
 }
 assert.equal(catalog.filter(isBookBloomSecret).length,8);
 assert.equal(catalog.filter(s=>s.system.techniqueKind==="pathAbility").length,5);
 assert.equal(catalog.filter(s=>s.system.techniqueKind==="npcAbility").length,2);
});
test("all seeded pathAbilities and NPC-only spells are rejected despite nominal rank 1",()=>{
 for(const item of catalog.filter(x=>!isStandaloneTechnique(x))){
  assert.equal(isBookBloomSecret(item),false,item.name);
 }
});
test("Bloom rank 1 from the character wizard has eight source-book choices",()=>{
 const p=path(),a=actor(p),before=JSON.stringify({p,a});
 const preview=previewBloomSecretAward(a,p,catalog);
 assert.equal(preview.allowed,true);
 assert.equal(preview.pending,1);
 assert.deepEqual(preview.options.map(x=>x.value),bloomIds);
 assert.equal(JSON.stringify({p,a}),before);
});
test("ranks 1-3 can learn only outstanding, never more grants than ranks",()=>{
 for(const rank of [1,2,3]){
  const p=path("Цветение",rank,rank),a=actor(p);
  assert.equal(bloomSecretState(p).valid,true);
  assert.equal(previewBloomSecretAward(a,p,catalog).options.length,8);
 }
 const p=path("Цветение",2,3);
 assert.equal(bloomSecretState(p).valid,false);
 assert.equal(previewBloomSecretAward(actor(p),p,catalog).allowed,false);
});
test("wrong Path, wrong source page or corrupted rank is blocked before creating any spell",()=>{
 for(const name of rules.path.filter(x=>x.system.category==="mystic"&&x.name!=="Цветение").map(x=>x.name)){
  const p=path(name),a=actor(p);
  assert.equal(isBookBloomPath(p),false,name);
  assert.equal(previewBloomSecretAward(a,p,catalog).allowed,false,name);
 }
 const p=path(),a=actor(p);
 for(const rank of [0,4,-1,1.5,"2",null]){
  p.system.rank=rank;assert.equal(previewBloomSecretAward(a,p,catalog).allowed,false);
 }
 p.system.rank=1;p.system.sourceLocator="RUS v1.8, с. 41";
 assert.equal(previewBloomSecretAward(a,p,catalog).allowed,false);
});
test("spoofed world sources: id/name/provenance/locator/rank/cost/range must all match",()=>{
 for(const mutate of [
  x=>x.name="Атакующее заклинание",
  x=>x.flags["hk-rpg"].contentId="spell-0007",
  x=>x.flags["hk-rpg"].sourceKey="untrusted",
  x=>x.system.sourceLocator="Some other translation",
  x=>x.system.mystery="Кошмары",
  x=>x.system.rank=2,
  x=>x.system.cost.soul=1,
  x=>x.system.range="far",
  x=>x.system.techniqueKind="npcAbility"
 ]){
  const item=spell("spell-0001");mutate(item);
  assert.equal(isBookBloomSecret(item),false,JSON.stringify(item));
 }
 assert.equal(isBookBloomSecret(spell("spell-0001",false)),false);
});
test("player cannot learn source spell twice even when prior copy has no provenance flags",()=>{
 const p=path("Цветение",2,2),a=actor(p,[{
  id:"custom",type:"spell",name:"Запутывание",system:{prepared:false},flags:{}
 }]);
 const options=previewBloomSecretAward(a,p,catalog).options;
 assert.deepEqual(options.map(x=>x.value),bloomIds.filter(id=>id!=="spell-0002"));
 assert.equal(planBloomSecretAward(a,p,catalog,"spell-0002").allowed,false);
});
test("only exact catalog choice is permitted and original Actor/World Item are unchanged",()=>{
 const p=path(),a=actor(p);
 const old=JSON.stringify({a,world:catalog.map(x=>x.name)});
 const plan=planBloomSecretAward(a,p,catalog,"spell-0002");
 assert.equal(plan.allowed,true);
 assert.equal(plan.choice.name,"Запутывание");
 assert.equal(plan.sourceItem.id,"world-spell-0002");
 assert.equal(planBloomSecretAward(a,p,catalog,"spell-0008").allowed,false);
 assert.equal(planBloomSecretAward(a,p,catalog,null).allowed,false);
 assert.equal(JSON.stringify({a,world:catalog.map(x=>x.name)}),old);
});
test("copying a spell preserves source prose, is unprepared, strips unsafe world ownership and stamps Path",()=>{
 const p=path(),source=spell("spell-0001");
 source.system.prepared=true;
 const before=JSON.stringify(source);
 const copied=buildBloomSpellItem(source,p);
 assert.equal(copied.type,"spell");
 assert.equal(copied.name,source.name);
 assert.equal(copied._id,undefined);
 assert.equal(copied.folder,undefined);
 assert.equal(copied.ownership,undefined);
 assert.equal(copied.sort,undefined);
 assert.equal(copied.system.prepared,false);
 assert.equal(copied.system.description,source.system.description);
 assert.equal(copied.img,source.img);
 assert.equal(copied.flags["hk-rpg"].mysticSecretAward.pathId,p.id);
 assert.equal(copied.flags["hk-rpg"].mysticSecretAward.contentId,"spell-0001");
 assert.equal(source.flags["hk-rpg"].mysticSecretAward,undefined);
 assert.equal(JSON.stringify(source),before); // no mutation
 assert.equal(buildBloomSpellItem(spell("spell-0007"),p),null);
});
test("successful grant completion decrements pending once and creates durable history only on Path",()=>{
 const p=path(),a=actor(p),item=embeddedSpell(spell("spell-0001"),p);
 a.items.push(item);
 const old=structuredClone(p.flags["hk-rpg"].pathAdvancement);
 const planned=planBloomSecretCompletion(a,p,item);
 assert.equal(planned.allowed,true,planned.reason);
 assert.equal(planned.pending,1);
 const record=planned.update["flags.hk-rpg.pathAdvancement"];
 assert.equal(record.pendingMysticSecrets,0);
 assert.deepEqual(record.secretAwards,[{contentId:"spell-0001",name:"Целебная Пыльца",itemId:item.id}]);
 assert.deepEqual(p.flags["hk-rpg"].pathAdvancement,old);
 p.flags["hk-rpg"].pathAdvancement=record;
 assert.equal(planBloomSecretCompletion(a,p,item).allowed,false);
 assert.equal(bloomSecretState(p).grants.length,1);
 assert.equal(previewBloomSecretAward(a,p,catalog).reason,"no-pending-secret");
});
test("interrupted second write recovers one stamped embedded Secret without creating a new one",()=>{
 const p=path("Цветение",2,2),a=actor(p);
 const first=embeddedSpell(spell("spell-0002"),p,"new-spell");
 a.items.push(first);
 const preview=previewBloomSecretAward(a,p,catalog);
 assert.equal(preview.allowed,false);
 assert.equal(preview.reason,"incomplete-grant-recover-first");
 const recovery=previewBloomSecretRecovery(a,p);
 assert.equal(recovery.allowed,true);
 assert.equal(recovery.recoveryItem,first);
 assert.equal(recovery.recoveryPlan.grant.contentId,"spell-0002");
 assert.equal(a.items.length,2);
 p.flags["hk-rpg"].pathAdvancement=
  recovery.recoveryPlan.update["flags.hk-rpg.pathAdvancement"];
 assert.equal(a.items.length,2);
 assert.equal(previewBloomSecretAward(a,p,catalog).allowed,true);
 assert.equal(previewBloomSecretAward(a,p,catalog).pending,1);
 assert.deepEqual(previewBloomSecretAward(a,p,catalog).options.map(x=>x.value),
  bloomIds.filter(id=>id!=="spell-0002"));
});
test("multiple interrupted grants or foreign-path stamped spells never auto-finalize",()=>{
 const p=path("Цветение",3,3),a=actor(p);
 a.items.push(embeddedSpell(spell("spell-0001"),p,"a"));
 a.items.push(embeddedSpell(spell("spell-0002"),p,"b"));
 assert.equal(previewBloomSecretAward(a,p,catalog).reason,"multiple-incomplete-grants");
 assert.equal(previewBloomSecretRecovery(a,p).allowed,false);
 assert.equal(planBloomSecretCompletion(a,p,a.items[1]).allowed,false);
 const fake=embeddedSpell(spell("spell-0003"),p,"foreign");
 fake.flags["hk-rpg"].mysticSecretAward.pathId="other-path";
 assert.equal(planBloomSecretCompletion(actor(p,[fake]),p,fake).allowed,false);
});
test("corrupted pending/history/inconsistent grants fail closed rather than minting extra spells",()=>{
 for(const rec of [
  {pendingMysticSecrets:"1"}, {pendingMysticSecrets:-1},
  {pendingMysticSecrets:2},
  {pendingMysticSecrets:1,secretAwards:[{contentId:"spell-0001",name:"Целебная Пыльца",itemId:"i"}]},
  {pendingMysticSecrets:0,secretAwards:[{contentId:"spell-0007",name:"Выжигание души",itemId:"i"}]},
  {pendingMysticSecrets:0,secretAwards:[{contentId:"spell-0001",name:"wrong",itemId:"i"}]}
 ]){
  const p=path();p.flags["hk-rpg"].pathAdvancement={...rec,waivedPoolRanks:0};
  const prev=previewBloomSecretAward(actor(p),p,catalog);
  assert.equal(prev.allowed,false,JSON.stringify(rec));
 }
});
test("no world library / no unclaimed spells gives explicit closed result, without fallback fabrication",()=>{
 const p=path(),a=actor(p);
 assert.equal(previewBloomSecretAward(a,p,[]).reason,"no-eligible-source-bloom-secrets");
 const noWorld=previewBloomSecretAward(a,p,catalog.filter(x=>x.type==="spell"&&x.name==="Наскок"));
 assert.equal(noWorld.allowed,false);
});
test("existing Path rank progression retains mystic pending and award history",()=>{
 const p=path("Цветение",1,1),a=actor(p);
 const first=embeddedSpell(spell("spell-0001"),p);
 a.items.push(first);
 p.flags["hk-rpg"].pathAdvancement=
  planBloomSecretCompletion(a,p,first).update["flags.hk-rpg.pathAdvancement"];
 a.system.effective={pools:{soul:{max:4}}};
 const advancement=planPathAdvancement(a,p,"pool");
 assert.equal(advancement.allowed,true,advancement.reason);
 const record=advancement.update["flags.hk-rpg.pathAdvancement"];
 assert.equal(record.pendingMysticSecrets,1);
 assert.equal(record.secretAwards.length,1);
 assert.equal(record.secretAwards[0].contentId,"spell-0001");
 p.system.rank=2;p.flags["hk-rpg"].pathAdvancement=record;
 assert.equal(bloomSecretState(p).valid,true);
});
test("only embedded character Paths can award; NPCs and detached Path Items are read-only",()=>{
 const p=path(),a=actor(p);
 assert.equal(previewBloomSecretAward({...a,items:[]},p,catalog).allowed,false);
 assert.equal(previewBloomSecretAward({system:{kind:"creature"},items:[p]},p,catalog).allowed,false);
 assert.equal(previewBloomSecretAward({system:{kind:"npc"},items:[p]},p,catalog).allowed,false);
});
test("UI uses active GM double confirmation, one create, then stamped Path completion",()=>{
 const ui=read("module/ui/mystic-secret-awards-ui.js"),sheet=read("module/sheets/actor-sheet.js");
 const hbs=read("templates/actor-bug-sheet.hbs");
 assert(ui.includes("withProgressionLock(actor"));
 assert(read("module/ui/milestone-ui.js").includes("game.user?.isGM===true"));
 assert(ui.includes("actor.createEmbeddedDocuments(\"Item\",[copy])"));
 assert(ui.includes("await path.update(structuredClone(plan.update))"));
 assert(read("module/ui/milestone-ui.js").includes("const busy=new Set()"));
 assert(ui.includes("previewMysticSecretRecovery(actor,path)"));
 assert(ui.includes("defaultYes:false"));
 assert(!ui.includes("actor.update("));
 assert(!ui.includes("new Roll("));
 assert(sheet.includes(".hk-learn-bloom-secret"));
 assert(hbs.includes('class="hk-learn-bloom-secret"'));
 assert(hbs.includes("Тайн ожидают выбора с Мастером"));
});
