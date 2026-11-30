import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => JSON.parse(readFileSync(new URL("../" + p, import.meta.url), "utf8"));
const rules = read("data/rules-core.json").items;
const registry = read("data/content-registry.json").records;
const schema = read("template.json").Item;
const get = (type,name) => rules[type].find(x => x.name === name).system;
test("MP-04 source corrections retain PARTIAL, identity and locators", () => {
  for (const [type,id,name] of [["art","art-0001","Быстрая Рука"],["art","art-0002","Разоружающий Выстрел"],["spell","spell-0001","Целебная Пыльца"],["spell","spell-0002","Запутывание"],["condition","condition-0004","Ослепление"],["condition","condition-0005","Паутинное удержание"],["condition","condition-0009","Истощение"]]) {
    const r = registry.find(x => x.id === id);
    assert.equal(r.name,name);
    assert.equal(r.type,type);
    assert.equal(r.state,"PARTIAL");
    assert.equal(r.locator,get(type,name).sourceLocator);
    assert.match(get(type,name).description,/Источник: RUS v1\.8/);
  }
  assert.equal(schema.art.sourceLocator,"");
  assert.equal(schema.spell.sourceLocator,"");
});
test("source costs and unsupported condition modifiers are explicit", () => {
  assert.deepEqual(get("art","Быстрая Рука").cost,{stam:3,soul:0});
  assert.deepEqual(get("art","Разоружающий Выстрел").cost,{stam:2,soul:0});
  assert.equal(get("spell","Целебная Пыльца").cost.soul,2);
  assert.equal(get("spell","Целебная Пыльца").range,"self");
  assert.equal(get("spell","Запутывание").cost.soul,2);
  assert.equal(get("condition","Ослепление").stacks.max,null);
  for (const name of ["Ослепление","Паутинное удержание"]) assert.deepEqual(get("condition",name).modifiers,{attackDiceDelta:0,defenseDiceDelta:0,speedDelta:0});
  assert.equal(get("condition","Истощение").stackable,false);
  assert.deepEqual(get("condition","Истощение").effects,[]);
});
