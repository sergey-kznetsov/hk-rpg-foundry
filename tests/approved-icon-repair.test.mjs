import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedIconTargets,planApprovedIconRepair} from "../module/content/approved-icon-plan.js";
const load=name=>JSON.parse(readFileSync(new URL("../data/"+name+".json",import.meta.url),"utf8"));
const registry=load("content-registry");
const seeds={"items-core":load("items-core"),"rules-core":load("rules-core")};
const target=registry.records.find(r=>r.id==="weapon-0001");
const icon=seeds["items-core"].items.weapon[0].img;
const source=(t=target,img="icons/svg/item-bag.svg",extra={})=>({
  _id:"world-"+t.id,type:t.type,name:t.name,img,
  flags:{"hk-rpg":{sourceKey:t.legacyKey,contentId:t.id,importedAt:"2026-11-28",...extra}}
});
test("all approved icon paths exactly match listed local image seeds",()=>{
  const {targets,errors}=approvedIconTargets(registry,seeds);
  assert.deepEqual(errors,[]);assert.equal(targets.size,45);
  assert.equal(targets.get(target.legacyKey).img,icon);
});
test("previously imported generic weapon art receives approved icon and baseline",()=>{
  const p=planApprovedIconRepair(registry,seeds,{items:[source()],actors:[]});
  assert.equal(p.planned,1);assert.deepEqual(p.conflicts,[]);
  assert.deepEqual(p.operations[0].patch,{
    img:icon,"flags.hk-rpg.syncBaseline":JSON.stringify({img:icon})
  });
});
test("repair is idempotent and never writes when asset already applied",()=>{
  assert.equal(planApprovedIconRepair(registry,seeds,{items:[source(target,icon)],actors:[]}).planned,0);
});
test("custom artwork, including empty icons, is never overwritten",()=>{
  for(const value of ["worlds/my-art.webp","",null]){
    const p=planApprovedIconRepair(registry,seeds,{items:[source(target,value)],actors:[]});
    assert.equal(p.planned,0);
    assert.equal(p.conflicts[0].reason,"custom-art-preserved");
  }
});
test("same-named unrelated world item and unproven provenance are untouched",()=>{
  const named=source();delete named.flags;
  assert.equal(planApprovedIconRepair(registry,seeds,{items:[named],actors:[]}).planned,0);
  const unproven=source(target,undefined,{importedAt:null});
  assert.equal(planApprovedIconRepair(registry,seeds,{items:[unproven],actors:[]}).planned,0);
});
test("identity mismatch and duplicate world-library source keys block updates",()=>{
  const mismatch=source(target,undefined,{contentId:"weapon-0034"});
  assert.equal(planApprovedIconRepair(registry,seeds,{items:[mismatch],actors:[]}).conflicts[0].reason,"unproven-identity");
  const duplicate=source();const second={...source(),_id:"another-world-id"};
  const p=planApprovedIconRepair(registry,seeds,{items:[duplicate,second],actors:[]});
  assert.equal(p.planned,0);assert.equal(p.conflicts[0].reason,"duplicate-identity");
});
test("baseline is preserved, but intentional post-sync edits are respected",()=>{
  const previous=source(target,undefined,{syncBaseline:JSON.stringify({"system.attack.damageBase":2,"img":"icons/svg/item-bag.svg"})});
  const p=planApprovedIconRepair(registry,seeds,{items:[previous],actors:[]});
  assert.equal(JSON.parse(p.operations[0].patch["flags.hk-rpg.syncBaseline"])["system.attack.damageBase"],2);
  assert.equal(JSON.parse(p.operations[0].patch["flags.hk-rpg.syncBaseline"]).img,icon);
  const changed=source(target,undefined,{syncBaseline:JSON.stringify({img:icon})});
  const x=planApprovedIconRepair(registry,seeds,{items:[changed],actors:[]});
  assert.equal(x.planned,0);assert.equal(x.conflicts[0].reason,"image-edited-after-sync");
});
test("malformed sync baseline prevents migration without touching data",()=>{
  const p=planApprovedIconRepair(registry,seeds,{items:[source(target,undefined,{syncBaseline:"{"})],actors:[]});
  assert.equal(p.planned,0);assert.equal(p.conflicts[0].reason,"invalid-baseline");
});
test("multiple imported inventory copies are independently upgraded without touching actor",()=>{
  const first=source(),second={...source(),_id:"two"};
  const p=planApprovedIconRepair(registry,seeds,{items:[],actors:[{_id:"actor1",items:[first,second]}]});
  assert.equal(p.planned,2);assert(p.operations.every(o=>o.parentId==="actor1"));
  assert(p.operations.every(o=>Object.keys(o.patch).every(x=>x==="img"||x==="flags.hk-rpg.syncBaseline")));
});
test("shield and armor reference items inherit their approved icons",()=>{
  const records=registry.records.filter(r=>["shield-0001","armor-0002"].includes(r.id));
  const p=planApprovedIconRepair(registry,seeds,{items:records.map(r=>source(r)),actors:[]});
  assert.equal(p.planned,2);
  assert(p.operations.every(o=>o.img.startsWith("systems/hk-rpg/assets/items/")));
});

test("approved MP-09-A focus icons are eligible although rule mechanics remain PARTIAL",()=>{
  const {targets,errors}=approvedIconTargets(registry,seeds);
  assert.deepEqual(errors,[]);
  for(let i=1;i<=4;i++){
    const id="focus-"+String(i).padStart(4,"0"),r=registry.records.find(r=>r.id===id);
    assert(r);assert.equal(r.state,"PARTIAL");
    assert.equal(targets.get(r.legacyKey).assetId,id+"-icon");
    const plan=planApprovedIconRepair(registry,seeds,{items:[source(r)],actors:[]});
    assert.equal(plan.planned,1,id);
    assert.deepEqual(plan.conflicts,[]);
    const op=plan.operations[0];
    assert.equal(op.img,"systems/hk-rpg/assets/items/focus/"+id+".webp");
    assert.deepEqual(Object.keys(op.patch).sort(),["flags.hk-rpg.syncBaseline","img"].sort());
    assert.equal(planApprovedIconRepair(registry,seeds,{items:[source(r,op.img)],actors:[]}).planned,0);
  }
});
test("approved focus icons never replace user art, actor resources or custom baselines",()=>{
 const r=registry.records.find(r=>r.id==="focus-0001"),art="worlds/custom/mage-talisman.webp";
 const p=planApprovedIconRepair(registry,seeds,{
   items:[],actors:[{_id:"a",system:{pools:{heart:{value:1}}},
     items:[source(r,"icons/svg/item-bag.svg",{syncBaseline:JSON.stringify({img:"icons/svg/item-bag.svg","system.quality":2})}),
       source(r,art)]}]
 });
 assert.equal(p.planned,1);
 assert.equal(p.operations[0].parentId,"a");
 assert.equal(p.operations[0].patch["system.quality"],undefined);
 assert.equal(JSON.parse(p.operations[0].patch["flags.hk-rpg.syncBaseline"])["system.quality"],2);
 assert(p.conflicts.some(x=>x.reason==="custom-art-preserved"));
});
