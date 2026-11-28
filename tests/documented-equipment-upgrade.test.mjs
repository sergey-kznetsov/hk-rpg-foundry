import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planDocumentedEquipmentUpgrade,documentedEquipmentRecords,backupDocumentedPatch} from "../module/content/documented-equipment-plan.js";
import {itemRuleHighlights} from "../module/sheets/item-rule-summary.js";
import {validateRegistry,checkSeedCoverage} from "../module/content/registry.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const names=["items-core","rules-core","actors-npcs","actors-creatures","manual-actors-core"];
const seeds=Object.fromEntries(names.map(name=>[name,load(name)]));
const registry=load("content-registry"),baseline=load("legacy-item-baseline-0.4.12");
const records=documentedEquipmentRecords(registry);
const r=id=>records.find(row=>row.id===id);
const seed=(type,name)=>seeds["items-core"].items[type].find(x=>x.name===name);
function legacy(row,system={},flags={},img="icons/svg/item-bag.svg"){
  return {_id:"item-"+row.id,type:row.type,name:row.name,img,system,
    flags:{"hk-rpg":{sourceKey:row.legacyKey,importedAt:"2026-01-01",...flags}}};
}
const plan=(items=[],actors=[])=>planDocumentedEquipmentUpgrade(registry,seeds,baseline,{items,actors});
function applyPatch(raw,patch){
  const next=JSON.parse(JSON.stringify(raw));
  for(const [path,value]of Object.entries(patch)){
    let cur=next;const parts=path.split(".");
    for(const k of parts.slice(0,-1)){cur[k]??={};cur=cur[k];}
    cur[parts.at(-1)]=value;
  }
  return next;
}
test("every documented weapon, armor and shield has a source description",()=>{
  assert.equal(records.length,41);
  assert.deepEqual(records.reduce((a,x)=>(a[x.type]=(a[x.type]??0)+1,a),{}),{
    weapon:34,shield:4,armor:3
  });
  assert(records.every(x=>x.state==="DATA_READY"&&x.locator));
  for(const type of ["weapon","shield","armor"]){
    for(const row of seeds["items-core"].items[type]){
      assert(row.system.description.trim().length>0,row.name);
      assert(row.system.effects===undefined||Array.isArray(row.system.effects),row.name);
    }
  }
  assert.equal(validateRegistry(registry).errors.length,0);
  assert.equal(checkSeedCoverage(registry,seeds).length,0);
});
test("old generic nail receives actual description and documented attack stats",()=>{
  const row=r("weapon-0001"),doc=legacy(row,{
    description:"",equipped:true,quality:1,weight:1,hands:1,price:0,
    attack:{stat:"pow",skill:"soldier",range:1,damageBase:2,damageType:"physical",kind:"melee",weaponTypes:[]},
    cost:{stamTax:1,stamInvestMax:3},flags:{},effects:[]
  });
  const result=plan([doc]);
  assert.equal(result.eligible,41);assert.equal(result.operations.length,1);
  const op=result.operations[0];
  assert.equal(op.patch["system.description"],seed("weapon","Гвоздь").system.description);
  assert.equal(op.patch["system.attack.damageBase"],3);
  assert.equal(op.patch["system.attack.documentRules"],true);
  assert.equal(op.patch["system.equipped"],undefined);
  assert.equal(op.patch["system.effects"],undefined); // special weapon effects are structured fields
  const after=applyPatch(doc,op.patch);
  assert.equal(after.system.equipped,true);
  assert.equal(plan([after]).operations.length,0);
});
test("old armor receives book text and verified defense without repairing wear",()=>{
  const row=r("armor-0002");
  const doc=legacy(row,{description:"",equipped:false,weight:1,
    defense:{dr:0,durability:{value:2,max:5},absorbBonus:1,absorbRerolls:0}});
  const op=plan([doc]).operations[0];
  assert.equal(op.patch["system.description"],seed("armor","Средняя броня").system.description);
  assert.equal(op.patch["system.defense.durability.max"],7);
  assert.equal(op.patch["system.defense.durability.value"],undefined);
  assert.equal(op.patch["system.equipped"],undefined);
  assert.equal(op.patch["system.defense.dashJumpPenalty"],1);
});
test("shields also regain description and source-backed shield rules",()=>{
  const row=r("shield-0003");
  const doc=legacy(row,{description:"",equipped:false,quality:1,
    defense:{ignoreRangedParryPenalty:false,rangedCoverFraction:0}});
  const op=plan([doc]).operations[0];
  assert.equal(op.patch["system.description"],seed("shield","Щит-крыло").system.description);
  assert.equal(op.patch["system.defense.ignoreRangedParryPenalty"],true);
  assert.equal(op.patch["system.equipped"],undefined);
});
test("manual descriptions survive, while other verified fields may upgrade",()=>{
  const row=r("weapon-0001");
  const doc=legacy(row,{description:"Авторская механика мастера",equipped:true,
    attack:{damageBase:2}});
  const p=plan([doc]);
  assert.equal(p.operations[0].patch["system.description"],undefined);
  assert.equal(p.operations[0].patch["system.attack.damageBase"],3);
  assert(p.conflicts.some(x=>x.path==="system.description"));
});
test("unrelated names, no import provenance, duplicates and incompatible IDs do not change",()=>{
  const row=r("weapon-0001"),foreign=legacy(row,{description:""});
  foreign.flags={};
  assert.equal(plan([foreign]).operations.length,0);
  const withoutProof=legacy(row,{description:""},{importedAt:null});
  assert.equal(plan([withoutProof]).operations.length,0);
  assert(plan([withoutProof]).conflicts.some(x=>x.reason==="unproven-import"));
  const duplicate=legacy(row,{description:""});
  assert.equal(plan([duplicate,{...duplicate,_id:"other"}]).operations.length,0);
  const incompatible=legacy(row,{description:""},{contentId:"weapon-0034"});
  assert.equal(plan([incompatible]).operations.length,0);
});
test("embedded copies are upgraded individually; inventory state remains untouched",()=>{
  const row=r("weapon-0001"),a=legacy(row,{description:"",equipped:true,quantity:2});
  const b={...legacy(row,{description:"",equipped:false}),_id:"second-copy"};
  const result=plan([],[{_id:"actor-one",items:[a,b]}]);
  assert.equal(result.operations.length,2);
  assert(result.operations.every(x=>x.parentId==="actor-one"));
  assert(result.operations.every(x=>x.patch["system.equipped"]===undefined));
});
test("sparse backup retains exact prior values for reversible upgrade",()=>{
  const row=r("weapon-0001");
  const op=plan([legacy(row,{description:"",attack:{damageBase:2}})]).operations[0];
  const backup=backupDocumentedPatch(op);
  assert.equal(backup.id,row.id);
  assert.deepEqual(backup.previous["system.description"],{exists:true,value:""});
  assert.deepEqual(backup.previous["system.attack.damageBase"],{exists:true,value:2});
  assert.equal(backup.previous["system.attack.documentRules"].exists,false);
  assert.equal(Object.keys(backup.previous).length,Object.keys(op.patch).length);
});
test("empty numeric JSON is not absence of properties: meaningful read-only rules appear",()=>{
  const nail=seed("weapon","Гвоздь"),needle=seed("weapon","Игла");
  assert.deepEqual(nail.system.effects??[],[]);
  assert(itemRuleHighlights({type:"weapon",system:nail.system}).some(x=>x.includes("Переброс")));
  assert(itemRuleHighlights({type:"weapon",system:needle.system}).some(x=>x.includes("Инициативы")));
  assert(itemRuleHighlights({type:"armor",system:seed("armor","Средняя броня").system})
    .some(x=>x.includes("Прочность")));
  assert(itemRuleHighlights({type:"shield",system:seed("shield","Щит-крыло").system})
    .some(x=>x.includes("Укрытие")));
  const p=readFileSync(new URL("../templates/item-weapon-sheet.hbs",import.meta.url),"utf8");
  assert.match(p,/ruleHighlights/);
  assert.match(p,/Дополнительные числовые эффекты/);
});
