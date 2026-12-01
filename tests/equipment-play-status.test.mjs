import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {itemPlayStatus,actorPlayStatuses} from "../module/mechanics/equipment-play-status.js";
const item=(type,system={},name="Пример")=>({id:type+"1",name,type,system});
const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("unworn weapons are clearly unavailable and worn weapons become actionable",()=>{
 assert.equal(itemPlayStatus(item("weapon",{equipped:false})).usable,false);
 const active=itemPlayStatus(item("weapon",{equipped:true,attack:{damageBase:2}}));
 assert.equal(active.state,"ready");
 assert.equal(active.usable,true);
 assert.match(active.detail,/атак/i);
 const hk=file("module/hk.js");
 assert(hk.includes('weapon.system?.equipped!==true'));
});
test("armor requires equipped and strictly positive durability",()=>{
 const template={equipped:true,defense:{dr:2,durability:{value:3,max:5}}};
 assert.equal(itemPlayStatus(item("armor",template)).usable,true);
 template.defense.durability.value=0;
 assert.equal(itemPlayStatus(item("armor",template)).state,"broken");
 template.equipped=false;
 assert.equal(itemPlayStatus(item("armor",template)).state,"stored");
});
test("shield requires equipment; wall shield must have durability",()=>{
 assert.equal(itemPlayStatus(item("shield",{equipped:false,defense:{}})).usable,false);
 assert.equal(itemPlayStatus(item("shield",{equipped:true,defense:{wallMode:false,durability:{value:0}}})).usable,true);
 assert.equal(itemPlayStatus(item("shield",{equipped:true,defense:{wallMode:true,durability:{value:0}}})).usable,false);
});
test("a worn manual charm spends Marks but is NOT advertised as an automatic effect",()=>{
 const source=JSON.parse(file("data/items-core.json")).items.charm[0];
 assert.equal(source.system.manualResolution,true);
 assert.deepEqual(source.system.effects,[]);
 const p=itemPlayStatus(item("charm",{...source.system,equipped:true},source.name));
 assert.equal(p.usable,true);
 assert.equal(p.automated,false);
 assert.equal(p.state,"manual");
 assert.equal(p.requiresGM,true);
 assert.match(p.detail,/не активируется автоматически/);
});
test("focus remains unattuned until a known technique and rest are confirmed",()=>{
 const off=itemPlayStatus(item("focus",{attuned:false}));
 assert.equal(off.usable,false);
 assert.match(off.detail,/Отдых/);
 const on=itemPlayStatus(item("focus",{attuned:true}));
 assert.equal(on.usable,true);
 assert.equal(on.automated,false);
});
test("consumables distinguish quantity and manual effects",()=>{
 const consumable=item("consumable",{quantity:2,manualResolution:true});
 assert.equal(itemPlayStatus(consumable).usable,true);
 assert.equal(itemPlayStatus(consumable).requiresGM,true);
 consumable.system.quantity=0;
 assert.equal(itemPlayStatus(consumable).state,"empty");
 assert.equal(itemPlayStatus(consumable).usable,false);
});
test("status readouts are read-only and cover every Item in the Actor",()=>{
 const actor={items:[item("weapon",{equipped:true}),item("charm",{equipped:true,effects:[]}),
  item("armor",{equipped:false}),item("gear",{equipped:true})]};
 const before=JSON.stringify(actor);
 const statuses=actorPlayStatuses(actor);
 assert.equal(statuses.length,4);
 assert.equal(statuses.find(s=>s.type==="charm").state,"manual");
 assert.equal(JSON.stringify(actor),before);
});
test("character sheet and HUD show status, and HUD no longer silently cuts inventories",()=>{
 const tpl=file("templates/actor-bug-sheet.hbs");
 const hud=file("module/ui/token-panel.js"),sheet=file("module/sheets/actor-sheet.js");
 assert(tpl.includes("hk-equipment-readiness"));
 assert(sheet.includes("data.playStatuses=actorPlayStatuses(this.actor)"));
 assert(hud.includes("actorPlayStatuses(actor)"));
 assert(hud.includes('i.system?.equipped === true'));
 assert(!hud.includes(".slice(0, 8)"));
 assert(!hud.includes(".slice(0, 6)"));
});
