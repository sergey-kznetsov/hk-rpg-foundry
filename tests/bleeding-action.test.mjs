import test from "node:test";
import assert from "node:assert/strict";
import { BLEEDING_PATH, resolveBleedingTurn } from "../module/actions/bleeding-action.js";

function fixture(t) {
  const priorGame = globalThis.game;
  const priorUi = globalThis.ui;
  const receipts = {};
  const condition = {
    id: "bleed", name: "Кровотечение", type: "condition", system: { stacks: { value: 3 } },
    flags: { "hk-rpg": { contentId: "condition-0002" } },
    getFlag(namespace, key) { return this.flags[namespace]?.[key]; },
    async update(fields) {
      if (this.fail) throw new Error("condition write interrupted");
      this.system.stacks.value = fields["system.stacks.value"];
    }
  };
  const actor = {
    uuid: "Actor.bug", name: "Жук", isOwner: true, items: [condition], flags: { "hk-rpg": receipts },
    getFlag(_namespace, key) { return receipts[key]; },
    async update(fields) { receipts.bleedingTurns = structuredClone(fields[BLEEDING_PATH]); return this; }
  };
  const combatant = { id: "bug", actor };
  const combat = { id: "fight", round: 1, turn: 0, started: true, combatant, combatants: [combatant] };
  const gm = { id: "gm", isGM: true };
  globalThis.game = { user: gm, users: { activeGM: gm }, combat };
  globalThis.ui = { notifications: { info() {}, warn() {} } };
  t.after(() => { globalThis.game = priorGame; globalThis.ui = priorUi; });
  const hits = [];
  const locks = { acquireResourceWrite: () => "lock", releaseResourceWrite() {} };
  const applyDamage = async (target, hit, { beforeWrite, bleedingReceipt }) => {
    if (!beforeWrite()) return;
    hits.push(hit);
    await target.update({ [BLEEDING_PATH]: bleedingReceipt });
  };
  return { actor, combat, condition, hits, gm, run: () => resolveBleedingTurn(actor, combat, { applyDamage, locks }) };
}

test("native turn resolves natural Bleeding, reduces the condition and guards a replay", async t => {
  const f = fixture(t);
  assert.equal(await f.run(), true);
  assert.deepEqual(f.hits.map(hit => [hit.amount, hit.damageType, hit.ignoreDR]), [[3, "natural", Number.MAX_SAFE_INTEGER]]);
  assert.equal(f.condition.system.stacks.value, 2);
  assert.equal(await f.run(), false);
  f.combat.round++;
  assert.equal(await f.run(), true);
  assert.equal(f.hits.length, 2);
});

test("a failed embedded write resumes without hitting the Actor twice", async t => {
  const f = fixture(t);
  f.condition.fail = true;
  const errors = t.mock.method(console, "error", () => {});
  assert.equal(await f.run(), false);
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(f.hits.length, 1);
  assert.equal(f.condition.system.stacks.value, 3);
  f.condition.fail = false;
  assert.equal(await f.run(), true);
  assert.equal(f.hits.length, 1);
  assert.equal(f.condition.system.stacks.value, 2);
});

test("player, wrong turn and an unverified condition cannot apply Bleeding", async t => {
  const f = fixture(t);
  globalThis.game.user = { id: "player", isGM: false };
  assert.equal(await f.run(), false);
  globalThis.game.user = f.gm;
  const own = f.combat.combatant;
  f.combat.combatant = { id: "other", actor: { uuid: "Actor.other" } };
  assert.equal(await f.run(), false);
  f.combat.combatant = own;
  delete f.condition.flags["hk-rpg"].contentId;
  assert.equal(await f.run(), false);
  assert.equal(f.hits.length, 0);
});
