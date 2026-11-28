import test from "node:test";
import assert from "node:assert/strict";
import {planLibrary} from "../module/content/library-sync.js";
const key="weapon:book:Nail";
const reg=(state="DATA_READY")=>({records:[{id:"weapon-0001",type:"weapon",name:"Nail",legacyKey:key,state}]});
const seeds={"items-core":{source:"book",items:{weapon:[{name:"Nail",system:{attack:{damageBase:4},description:"new",equipped:true}}]}},"rules-core":{items:{}}};
const base={byKey:{[key]:0},values:[{"system.attack.damageBase":2,"system.description":"","system.weight":1}]};
function doc(extra={},flags={}){return {documentName:"Item",raw:{_id:"abc",type:"weapon",name:"Nail",system:{attack:{damageBase:2},description:"",weight:9,equipped:false,...extra},flags:{"hk-rpg":{sourceKey:key,importedAt:"old",...flags}}}}}
test("legacy upgrade writes explicit fields only and binds ID",()=>{const p=planLibrary(reg(),seeds,base,[doc()]);const u=p.operations[0].patch;assert.equal(u["system.attack.damageBase"],4);assert.equal(u["system.description"],"new");assert.equal(u["system.weight"],undefined);assert.equal(u["system.equipped"],undefined);assert.equal(u["flags.hk-rpg.contentId"],"weapon-0001")});
test("manual edits are retained",()=>{const p=planLibrary(reg(),seeds,base,[doc({description:"GM text",attack:{damageBase:7}})]);assert.equal(p.operations[0].patch["system.description"],undefined);assert.equal(p.conflicts.length,2)});
test("partial content only migrates identity and baseline",()=>{const p=planLibrary(reg("PARTIAL"),seeds,base,[doc()]);assert.equal(Object.keys(p.operations[0].patch).some(k=>k.startsWith("system.")),false)});
test("same name without provenance is not adopted",()=>{const d=doc();d.raw.flags={};const p=planLibrary(reg(),seeds,base,[d]);assert.equal(p.operations.length,0);assert.equal(p.missing.length,1)});
test("duplicate ID or legacy key blocks update",()=>{const p=planLibrary(reg(),seeds,base,[doc(),doc()]);assert.equal(p.operations.length,0);assert.equal(p.conflicts[0].reason,"duplicate-identity")});
test("mismatched ID blocks update",()=>{const p=planLibrary(reg(),seeds,base,[doc({}, {contentId:"weapon-9999"})]);assert.equal(p.operations.length,0);assert.equal(p.conflicts[0].reason,"identity-mismatch")});
test("repeat sync after successful upgrade makes no writes",()=>{const first=planLibrary(reg(),seeds,base,[doc()]).operations[0].patch;const d=doc({description:"new",attack:{damageBase:4}},{contentId:"weapon-0001",syncBaseline:first["flags.hk-rpg.syncBaseline"]});const p=planLibrary(reg(),seeds,base,[d]);assert.equal(p.operations.length,0);assert.equal(p.conflicts.length,0)});
test("actor migration changes ID only",()=>{const a={id:"npc-0001",type:"npc",name:"Bee",legacyKey:"bug:book:Bee",state:"PARTIAL"};const p=planLibrary({records:[a]},seeds,base,[{documentName:"Actor",raw:{_id:"actor",type:"bug",name:"Bee",flags:{"hk-rpg":{sourceKey:a.legacyKey}}}}]);assert.deepEqual(p.operations[0].patch,{"flags.hk-rpg.contentId":"npc-0001"})});
test("corrupt baseline blocks update instead of replacing",()=>{const p=planLibrary(reg(),seeds,base,[doc({}, {syncBaseline:"{"})]);assert.equal(p.operations.length,0);assert.equal(p.conflicts[0].reason,"invalid-baseline")});
