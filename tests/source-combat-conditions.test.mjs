import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { collectItemEffects } from "../module/mechanics/effects.js";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const conditions = read("data/rules-core.json").items.condition;
const records = read("data/content-registry.json").records;
const system = name => conditions.find(x => x.name === name).system;

test("six MP-04 condition cards retain exact source locators and manual work stays PARTIAL", () => {
  const expected = [
    ["condition-0001", "Дисбаланс", /119–120/],
    ["condition-0002", "Кровотечение", /120/],
    ["condition-0003", "Парализующий яд", /с\. 13\b/],
    ["condition-0006", "Захват", /117/],
    ["condition-0008", "Удушье", /120/],
    ["condition-0010", "Врата Смерти", /с\. 9.*120/],
  ];
  for (const [id, name, page] of expected) {
    const record = records.find(x => x.id === id);
    assert.equal(record.name, name);
    assert.match(record.locator, page);
    assert.equal(record.state, "PARTIAL");
    assert.match(system(name).sourceLocator, page);
    assert.match(system(name).description, /Источник: RUS v1\.8/);
  }
});

test("documented caps and non-automatic poison thresholds are represented without invented penalties", () => {
  assert.equal(system("Дисбаланс").stacks.max, 3);
  assert.equal(system("Дисбаланс").modifiers.defenseDiceDelta, 0);
  assert.match(system("Дисбаланс").description, /меньше в начале своего хода/);
  assert.equal(system("Кровотечение").stacks.max, null);
  assert.match(system("Кровотечение").description, /не складываются: действует большее значение/);
  assert.equal(system("Удушье").stacks.max, null);
  const poison = system("Парализующий яд");
  assert.equal(poison.stacks.max, null);
  assert.deepEqual(poison.modifiers, { attackDiceDelta: 0, defenseDiceDelta: 0, speedDelta: 0 });
  assert.deepEqual(collectItemEffects({ items: [{ type: "condition", system: poison }] }), []);
  assert.match(poison.description, /С 5.*С 10.*С 15.*С 20.*Мастер применяет пороги вручную/);
});
