/* MP-04: source inventory is separate from the playable Item library. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const index=read("data/trait-source-index.json"),rules=read("data/rules-core.json"),registry=read("data/content-registry.json");
const norm=s=>s.toLowerCase().replaceAll("ё","е").trim();
const byName=n=>index.entries.find(e=>e.name===n);
test("printed trait inventory tracks all eight sections and existing source IDs",()=>{
 assert.equal(index.count,index.entries.length);
 assert.equal(index.count,131);
 assert.equal(index.sections.length,8);
 assert.equal(index.sections.reduce((n,s)=>n+s.total,0),index.count);
 const known=index.entries.filter(e=>e.status==="EXISTING_PARTIAL");
 const missing=index.entries.filter(e=>e.status==="SOURCE_INDEXED_NOT_IMPORTED");
 assert.equal(known.length,rules.items.trait.length);
 assert.equal(missing.length,98);
 assert.equal(new Set(index.entries.map(e=>norm(e.name))).size,index.count);
 assert.equal(new Set(index.entries.map(e=>e.indexId)).size,index.count);
 for(const e of known){
  const r=registry.records.find(r=>r.id===e.contentId);
  assert.equal(r.name,e.seedName);assert.equal(r.type,"trait");
  assert(rules.items.trait.some(t=>t.name===e.seedName));
 }
 for(const e of missing){assert.equal(e.contentId,null);assert(!rules.items.trait.some(t=>norm(t.name)===norm(e.name)));}
});
test("source dependency edges resolve without inventing costs or treating examples as traits",()=>{
 for(const e of index.entries){
  assert(e.summary&&e.pages);assert(e.hunger===null||Number.isFinite(e.hunger));
  for(const name of [...(e.parent??[]),...(e.parentAny??[]),...(e.optionalParent??[]),...(e.ancestor??[]),...(e.excludes??[])])
   assert(byName(name),"unresolved "+name);
 }
 assert.deepEqual(byName("Скряга").parent,["Внешний Панцирь"]);
 assert.deepEqual(byName("Скряга").ancestor,["Мягкое Тело"]);
 assert.deepEqual(byName("Экзотический Яд").excludes,["Парализующий Яд"]);
 assert.equal(byName("Парализующий Яд").hunger,null);
 assert.deepEqual(byName("Пожиратель").variants.map(v=>v.hunger),[4,2,1]);
 assert.equal(byName("Жук-тягач").repeatHunger,2);
 assert.equal(byName("Жук-тягач").maxCopies,3);
 assert.deepEqual(byName("Удар").variants.map(v=>v.hunger),[1,2,3]);
 assert.equal(index.entries.filter(e=>e.name==="Шелкопряд").length,1);
 assert.equal(byName("Один Глаз"),undefined);
 assert.equal(byName("Мелкий Недостаток").examples.length,3);
 assert.equal(byName("Полипод").pages,"23");
 assert.equal(byName("Бесплотный").pages,"22");
});
