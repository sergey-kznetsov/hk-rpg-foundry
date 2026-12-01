/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 30, 32, 35–36: four Rank-1 martial Path attack-stat
// alternatives. This preview never rolls dice or changes actor resources.
const martialPath = (item, name) =>
 item?.type === "path" && item.name === name &&
 item.system?.category === "martial" &&
 Number.isSafeInteger(item.system?.rank) &&
 item.system.rank >= 1 && item.system.rank <= 3 &&
 String(item.system?.sourceLocator ?? "").includes("RUS v1.8");

export function pathAttackStatChoices(actor, {
 kind = "melee", baseStat = "pow", weight = null,
 weaponTypes = [], grapple = false
} = {}) {
 if (grapple === true || !["melee", "ranged"].includes(kind) ||
     !Array.isArray(weaponTypes)) return [];
 const rows = Array.from(actor?.items ?? []);
 const options = [];
 const add = (name, ability, statKey, page) => {
  if (rows.some(item => martialPath(item, name))) {
   options.push({
    pathName: name, ability, statKey, page,
    label: name + " — " + ability + " (" +
     (statKey === "grace" ? "Грация" : "Мощь") + ")"
   });
  }
 };
 if (kind === "melee" && baseStat === "pow") {
  const weightKnown = typeof weight === "number" && Number.isFinite(weight) && weight >= 0;
  const lightEnough = weightKnown && weight <= 2;
  if (lightEnough || weaponTypes.includes("needle"))
   add("Игла", "Быстрые удары", "grace", 30);
  if (lightEnough) add("Крюк", "Тонкий серп", "grace", 32);
 }
 if (kind === "ranged" && baseStat === "grace") {
  add("Праща", "Хорошая рука", "pow", 35);
  add("Склянка", "Лёгкий бросок", "pow", 36);
 }
 return options;
}
