# MP-03 — Foundry 13 combat QA follow-up: attack, equipment, initiative and post-roll reactions

**Date:** 2026-12-01. **Status:** released as **0.4.104** in `main`, **986/986 Node tests PASS / 0 failures**; no fresh Foundry 13 E2E yet. This note does not close MP-03.

**Verified release:** [GitHub Actions #46723123442](https://github.com/sergey-kznetsov/hk-rpg-foundry/actions/runs/46723123442) SUCCESS; [ZIP 0.4.104](https://raw.githubusercontent.com/sergey-kznetsov/hk-rpg-foundry/main/dist/hk-rpg-0.4.104.zip) **387 files / 13 942 050 bytes**, published by commit [7f0ea49](https://github.com/sergey-kznetsov/hk-rpg-foundry/commit/7f0ea49d8d0bd267b6c0855560506891c163de37). Source audit: 459 Item (41 DATA_READY / 418 PARTIAL), 281 approved icons, 0 structural errors / 15 warnings.

## Concrete evidence

In a real Foundry 13 Stable 347 scene, the owner reported from a retest labelled `0.4.103`:

1. Clicking Attack on a hand-made equipped weapon gives **«списание атаки или счётчик не подтверждены»** and creates no resolved attack card.
2. Equipping the hand-made Item on `MP03-Цель` while in Combat displays **`invalid-equipment-state`**.
3. Per-combatant native Combat Tracker initiative does not work.
4. Mouse-box selecting two or more tokens does not reveal the group initiative action.
5. The required table flow is **roll an attack with no mandatory target → publish success count in chat → the owner of the announced recipient right-clicks the number of successes → menu: dodge, weapon/shield parry, defense or attack in response → recorded reaction roll → active GM checks costs, armor/soak and applies damage only once**.

New screenshots and owner observations are real QA evidence for the **old version 0.4.103**. This implementation was not run live against those screenshots. The linked `codex://threads/...` and Windows `C:\Users\Home\...` are local app resources, not repository files. A prior `MP03-QA-Report.md` is available for the 0.4.100 round.

## Code changes in this candidate

- `module/mechanics/equipment-toggle.js`: accept absent, null, booleans or exact legacy form `"false"/"true"`, `0/1` for *ordinary* equipment state `equipped`. **Focus attunement and armor keep strict boolean validation**; unknown values remain denied. In combat weapon/sheath requires an explicit **minor-action Speed cost** confirmation. Speed is *not automatically deducted*: no persistent action-budget ledger exists. Armor still requires GM resolution and explicit Stamina according to book.
- `module/mechanics/resource-plans.js` and `module/hk.js`: attack debit checks a same-UUID Actor document returned by Foundry `update` as well as an up-to-date current Actor, using exact Stamina and turn-stamp readback. A failed/uncertain write remains blocked, not claimed successful; zero-cost no-stamp attacks still perform no empty write.
- `module/documents/combat.js` and `module/documents/combatant.js`: both Foundry 13 entry points `Combat.rollInitiative` and `Combatant.rollInitiative` use the existing HK initiative calculation (sum of Grace d6 + permitted equipment/traits), not a default d20. Confirmation is needed before overwriting an existing value. Source: [Foundry v13 Combat API](https://foundryvtt.com/api/v13/classes/foundry.documents.Combat.html), [Combatant API](https://foundryvtt.com/api/v13/classes/foundry.documents.Combatant.html).
- `module/ui/token-panel.js`: after box selection, refresh the panel on a microtask; a GM sees large group roll/reroll controls **above** the one-token inventory (even without an individually owned Actor). Selection and current Combat are validated again when confirming. Unselected combatants are never changed.
- `module/hk.js` and `module/ui/incoming-defense.js`: ordinary attack card no longer records a fixed damage target. The optional provisional Target is used only for range preview (if any) and does not authorize damage to an arbitrarily distant target. The chat card's success number and linked native Foundry `.dice-total` open the recipient's reaction chooser on right click. Button alternative supports touch. The owner picks a currently owned scene token after the attack; a response records a d6 roll and attack message ID + target Actor UUID. The active GM matches this response to the selected recipient and must confirm non-reacted hits before damage. No automatic damage on click, and existing per-card/per-Actor replay protections remain. Counterattack remains *manual GM resolution* rather than invented automated attack permission.
- `module/mechanics/defense-reactions.js`: book p.118 weapon parry (Power dice, Quality caps extra invested Stamina, 2 dice per extra Stamina, -1 die vs ranged); shield parry retains its separate Quality bonus. Weapon parry must reference an equipped owned Item, replay verifier uses the recorded d6 results and matching Item ID.

**Source check:** RUS 1.8 printed p.118 (PDF p.119): minor actions cost Speed equal to twice the object's Weight, minimum one; parry is Power with a shield or weapon; only **shield** adds Quality dice; for weapon parry, extra Stamina grants two dice per point and maximum extra Stamina is the weapon's Quality. All other exceptional move/intercept effects remain for GM. The attack-roll output is a *declaration*, not automatic damage.

## Regression tests

`tests/mp03-postroll-chat-combat.test.mjs`: no-target defender selection, permission restrictions, counterattack non-damage, equipped weapon parry with source dice, legacy handmade Item boolean, critical exact Actor readback and native chat right-click wiring.

`tests/mp03-foundry13-tracker-init.test.mjs`: per-row tracker and whole Combat initiative, dedupe, confirmation before reroll, Combatant wrapper, owner/scenario permissions and both CONFIG registrations.

`tests/group-initiative.test.mjs`: box-selection deferred callout in top panel, GM visibility even without individually owned Actor, controls for overwrite and no overwrite.

Older `tests/defense-reactions.test.mjs` now correctly prohibits auto-popup on an attacker’s post-roll targetless message. Existing source-book/damage-replay tests are retained.

## Required **live** acceptance on an isolated test world

1. Confirm `game.system.version` equals **0.4.104**. **Only a fully backed-up test world / restored copy**; original `hn` is not migrated.
2. On two linked and two unlinked test tokens, select them with mouse marquee (and Ctrl-click) as active GM. **«Инициатива группы»** must appear above the inventory; repeated selection must not hide it. Confirm roll; check that each selected, unmatched participant is skipped and no unrelated participant gets initiative. Reroll requires explicit confirmation.
3. Click the native die on each Combatant's row and on the whole group. Verify sum of Grace d6, written Combatant initiative (including after reload), no default d20 and no duplicate initiative/turn update.
4. Add a handmade `weapon` Item on a test Actor; test `equipped` absent, false, `"false"`, true. Try equip/unequip both in and out of combat. In battle approve manual Speed action. Confirm state persists and no unexplained `invalid-equipment-state`. Armor still requires separate GM confirmation.
5. From an owned attacking token roll Attack **without any Target**, even when another enemy token is on the map. Confirm attack spends only documented Stamina and produces a chat card + native d6. Right-click both the card number and original dice total. As defender declare your owned token, choose dodge then weapon parry (in separate new attacks), or decline. A single defenseResponse with real dice and correct Actor UUID appears; no damage yet. Try counterattack: it produces only a manual declaration.
6. As GM choose the declared recipient and apply damage. Check defensive successes, armor, soak, Heart/Stamina before and after. Click again: no repeated damage; prevent applying to any other Actor without a fresh, valid GM decision. Try no response (GM confirmation required), reload and click again, cancel and retry, and concurrent resource change. Restore snapshots if the test alters them.
7. Save PASS/FAIL/BLOCKED, Foundry 13 build number, GM/Player role, system version, and **sanitized** error stack if a step fails.

**Outstanding:** without a real Foundry session and the world snapshot it is not correct to claim that these corrections have passed live QA or that the original `hn` blockers are solved. The earlier unresolved 11 blockers / 1044 source-field differences remain separate from this combat bugfix.
