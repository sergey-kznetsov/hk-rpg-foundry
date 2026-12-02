import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {previewBloomChargeLongShot,bloomChargeCloseRange,isSourceBloomCharge}
 from "../module/mechanics/spell-long-shot.js";
import {slingLongShotPath} from "../module/mechanics/sling-long-shot.js";
import {isBookBloomSecret} from "../module/mechanics/mystic-secret-awards.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const rules=JSON.parse(read("data/rules-core.json")).items;
const records=JSON.parse(read("data/content-registry.json")).records;
const path=(name,rank=1)=>{
 const seed=rules.path.find(t=>t.name===name);assert(seed,name);
 return {type:"path",id:"path-"+name,name,system:{...structuredClone(seed.system),rank},
  flags:{"hk-rpg":{}}};
};
const spell=(name="Заряд")=>{
 const seed=rules.spell.find(t=>t.name===name),registry=records.find(t=>t.type==="spell"&&t.name===name);
 assert(seed&&registry,name);
 return {type:"spell",id:"spell-"+name,name,system:{...structuredClone(seed.system)},
  flags:{"hk-rpg":{contentId:registry.id,sourceKey:registry.legacyKey,importedAt:"2026-12-01"}}};
};
const actor=({insight=3,half=0,soul=3,prepared=false,kind="character"}={})=>{
 const s=spell();s.system.prepared=prepared;
 const a={items:[path("Праща"),path("Цветение"),s],
  system:{kind,effective:{stats:{insight:{value:insight,half}}},
   pools:{soul:{value:soul,max:7}}}};
 return {a,s};
};
const t=(id,distance)=>({id,name:"Цель "+id,distance});
const preview=(a,s,d=3)=>previewBloomChargeLongShot(a,s,[t("a",d)]);

test("source RUS v1.8: Bloom Charge really is Close range complexity 2, manual opposed resolution",()=>{
 const {a,s}=actor();
 assert.match(s.system.sourceLocator,/57–58, 67/);
 assert.equal(s.name,"Заряд");
 assert.equal(s.system.range,"close");
 assert.equal(s.system.cost.soul,2);
 assert.equal(s.system.manualResolution,true);
 assert.match(s.system.description,/Панцирь против Проницательности/);
 assert(isBookBloomSecret(s));
 assert(isSourceBloomCharge(a,s));
 assert(slingLongShotPath(a));
});
test("Close spell range is ceil(half effective Insight), including legitimate half units",()=>{
 for(const [value,half,expected]of [
  [1,0,1],[2,0,1],[3,0,2],[3,1,2],[4,0,2],
  [4,1,3],[5,0,3],[5,1,3],[6,0,3],[6,1,4],[7,0,4]
 ]){
  const {a}=actor({insight:value,half});
  assert.equal(bloomChargeCloseRange(a),expected,value+"+"+half+"/2");
 }
});
test("range preview: Insight 3, base Close=2, with Long Shot=4 and distance 3 at −1",()=>{
 const {a,s}=actor();
 const p=preview(a,s,3);
 assert.equal(p.allowed,true);
 assert.equal(p.baseRange,2);
 assert.equal(p.extendedRange,4);
 assert.equal(p.maxPenalty,1);
 assert.deepEqual(p.targets,[{
  id:"a",name:"Цель a",distance:3,extraSquares:1,penalty:1,needsLongShot:true
 }]);
 assert.equal(p.manualOnly,true);
});
test("range 4 reaches double limit at −2 dice; beyond 4 is blocked",()=>{
 const {a,s}=actor();
 assert.equal(preview(a,s,4).maxPenalty,2);
 const bad=preview(a,s,5);
 assert.equal(bad.allowed,false);
 assert.equal(bad.reason,"target-beyond-double-range");
});
test("one selected token can count twice, roles still require GM approval",()=>{
 const {a,s}=actor();
 const p=preview(a,s,4);
 assert.equal(p.allowed,true);
 assert.match(p.targetChoiceNote,/Один выбранный жук/);
});
test("two separate targets receive individual penalties rather than one invented combined roll",()=>{
 const {a,s}=actor();
 const p=previewBloomChargeLongShot(a,s,[t("a",2),t("b",4)]);
 assert.equal(p.allowed,true);
 assert.equal(p.targets.length,2);
 assert.deepEqual(p.targets.map(x=>x.penalty),[0,2]);
 assert.equal(p.maxPenalty,2);
 assert.match(p.targetChoiceNote,/Мастер определяет первую/);
 assert.match(p.resolutionNote,/встречная проверка/);
 assert.equal(p.manualOnly,true);
});
test("one beyond doubling invalidates preview even when another is in original range",()=>{
 const {a,s}=actor();
 const p=previewBloomChargeLongShot(a,s,[t("a",2),t("b",5)]);
 assert.equal(p.allowed,false);
 assert.equal(p.reason,"target-beyond-double-range");
});
test("targets entirely inside original range never require Long Shot",()=>{
 const {a,s}=actor();
 for(const list of [[t("a",1)],[t("a",1),t("b",2)]]){
  const p=previewBloomChargeLongShot(a,s,list);
  assert.equal(p.allowed,false);
  assert.equal(p.reason,"no-extended-target");
  assert.equal(p.maxPenalty,0);
 }
});
test("partial measured grid cells pay one die per begun extra cell, without extra range",()=>{
 const {a,s}=actor();
 assert.equal(preview(a,s,2.01).maxPenalty,1);
 assert.equal(preview(a,s,3.01).maxPenalty,2);
 assert.equal(preview(a,s,4.001).reason,"target-beyond-double-range");
});
test("unprepared base Charge is a 20-round ritual, prepared Charge has no ritual delay",()=>{
 for(const prepared of [false,true]){
  const {a,s}=actor({prepared});
  const p=preview(a,s);
  assert.equal(p.allowed,true);
  assert.equal(p.prepared,prepared);
  assert.equal(p.ritualRounds,prepared?0:20);
  assert.equal(p.soulCost,2);
 }
});
test("not enough Soul or ambiguous Soul value blocks the declaration, without spending",()=>{
 for(const soul of [0,1,-1,NaN]){
  const {a,s}=actor({soul});
  const p=preview(a,s);
  assert.equal(p.allowed,false,String(soul));
  assert.equal(p.reason,"insufficient-soul");
 }
 const {a,s}=actor();a.system.pools.soul.value=undefined;
 assert.equal(preview(a,s).reason,"insufficient-soul");
});
test("invalid or unavailable effective Insight never gives free extra spell range",()=>{
 for(const insight of [NaN,null,-1,1.5,"3"]){
  const {a,s}=actor({insight});
  assert.equal(preview(a,s).reason,"effective-insight-unavailable",String(insight));
 }
 for(const half of [-1,0.5,2,"0",null]){
  const {a,s}=actor({half});
  assert.equal(preview(a,s).reason,"effective-insight-unavailable",String(half));
 }
 const missing=actor();missing.a.system.effective.stats.insight.value=undefined;
 assert.equal(preview(missing.a,missing.s).reason,"effective-insight-unavailable");
 const missingHalf=actor();missingHalf.a.system.effective.stats.insight.half=undefined;
 assert.equal(preview(missingHalf.a,missingHalf.s).reason,"effective-insight-unavailable");
});
test("wrong sources, fake spell, other Bloom mysteries and NPC ability are blocked",()=>{
 const {a,s}=actor();
 const other=spell("Целебная Пыльца");
 a.items.push(other);
 assert.equal(previewBloomChargeLongShot(a,other,[t("a",3)]).allowed,false);
 a.items.pop();
 for(const mutate of [
  x=>x.name="Заряд: домашний",
  x=>x.flags["hk-rpg"].contentId="spell-0005",
  x=>x.flags["hk-rpg"].sourceKey="wrong",
  x=>x.system.range="far",
  x=>x.system.cost.soul=0,
  x=>x.system.manualResolution=false,
  x=>x.system.techniqueKind="npcAbility"
 ]){
  const clone=structuredClone(s);mutate(clone);
  const ac={...a,items:[...a.items.filter(i=>i!==s),clone]};
  assert.equal(preview(ac,clone).allowed,false,clone.name);
 }
});
test("character must own real Bloom and Sling source Paths at legal ranks",()=>{
 const {a,s}=actor();
 for(const name of ["Праща","Цветение"]){
  const clone={...a,items:a.items.filter(x=>x.name!==name)};
  assert.equal(preview(clone,s).allowed,false,name);
 }
 for(const rank of [0,4,1.5,"2"]){
  const p=a.items.find(x=>x.name==="Праща");p.system.rank=rank;
  assert.equal(preview(a,s).allowed,false,String(rank));
 }
});
test("a copied or detached spell and NPC actors never get a preview",()=>{
 const {a,s}=actor();
 const cloned=structuredClone(s);
 assert.equal(preview(a,cloned).allowed,false);
 for(const kind of ["npc","creature","other"]){
  const newActor={...a,system:{...a.system,kind}};
  assert.equal(preview(newActor,s).allowed,false);
 }
});
test("valid targets require unique ids, names, measured numeric distances and max two targets",()=>{
 const {a,s}=actor();
 for(const targetList of [
  [],[t("a",3),t("b",3),t("c",3)],
  [t("a",3),t("a",4)],
  [{id:"",name:"X",distance:3}],
  [{id:"a",name:"",distance:3}],
  [t("a","3")],[t("a",NaN)],[t("a",-1)],[t("a",Infinity)],
  [null],null
 ]){
  const p=previewBloomChargeLongShot(a,s,targetList);
  assert.equal(p.allowed,false,JSON.stringify(targetList));
  assert(["select-one-or-two-targets","invalid-target-or-distance"].includes(p.reason));
 }
});
test("preview is pure: spell, Path ranks, prepared flags and resources do not change",()=>{
 const {a,s}=actor({soul:7,insight:5,half:1});
 const old=JSON.stringify(a);
 const result=previewBloomChargeLongShot(a,s,[t("a",4),t("b",6)]);
 assert.equal(result.allowed,true);
 assert.deepEqual(result.targets.map(x=>x.penalty),[1,3]);
 assert.equal(JSON.stringify(a),old);
 assert.equal(Object.hasOwn(result,"update"),false);
});
test("book-verified spell limitations: cast costs/rolls/status are strictly GM manual",()=>{
 const ui=read("module/ui/spell-long-shot-ui.js");
 assert(ui.includes("game.hk?.HK?.getSquaresBetween?.(caster,target)"));
 assert(ui.includes("if(tokens.length!==1)"));
 assert(ui.includes("if(targets.length<1||targets.length>2)"));
 assert(ui.includes("defaultYes:false"));
 assert(ui.includes("JSON.stringify(first.plan)!==JSON.stringify(second.plan)"));
 assert(ui.includes("ТОЛЬКО РАСЧЁТ ДЛЯ МАСТЕРА"));
 assert(ui.includes("Заклинание НЕ СОТВОРЕНО"));
 assert(ui.includes("await ChatMessage.create("));
 for(const s of ["actor.update(","spell.update(","spendSoul(","spendStamina(","rollPool(","new Roll("])
  assert(!ui.includes(s),s);
});
test("existing usable spell/GM manual guards are unchanged; new control is source gated",()=>{
 const hk=read("module/hk.js"),sheet=read("module/sheets/actor-sheet.js");
 const tpl=read("templates/actor-bug-sheet.hbs");
 const manual=hk.indexOf('if (item.system?.manualResolution === true) {');
 const warning=hk.indexOf('return ui.notifications.warn("HKRPG: эта техника разрешается Мастером вручную; ресурсы не списаны.");',manual);
 const spend=hk.indexOf('if(!await HK.spendResources(actor,{soul:soulCost,stam:stamCost}))',manual);
 assert(manual>=0&&warning>manual&&spend>warning);
 assert(sheet.includes("isSourceBloomCharge(this.actor,i)&&!!slingLongShotPath(this.actor)"));
 assert(sheet.includes('html.find(".hk-preview-spell-long-shot")'));
 assert(tpl.includes('class="hk-preview-spell-long-shot"'));
 assert(tpl.includes("Длинный выстрел (расчёт)"));
 assert.equal(JSON.parse(read("system.json")).id,"hk-rpg");
});
