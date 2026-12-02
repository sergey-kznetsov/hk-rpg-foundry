/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 45–47. One starting rank, four distinct skills per proficiency.
export const bookProficiencies = [
  { key: "soldier", name: "Солдат", skills: ["Уход за снаряжением", "Атлетика", "Тактика", "Знания (военные)"] },
  { key: "priest", name: "Жрец", skills: ["Медицина", "Убеждение", "Ритуалы", "Знания (богословие)"] },
  { key: "noble", name: "Знать", skills: ["Этичность", "Обман", "Интуиция", "Знания (политика)"] },
  { key: "farmer", name: "Фермер", skills: ["Стойкость", "Уход за снаряжением", "Торговля", "Знания (местные)"] },
  { key: "hunter", name: "Охотник", skills: ["Выживание", "Восприятие", "Воровство", "Знания (природа)"] },
  { key: "magician", name: "Фокусник", skills: ["Выступление (трюки)", "Восприятие", "Обман", "Знания (магические)"] },
  { key: "bandit", name: "Бандит", skills: ["Выживание", "Воровство", "Запугивание", "Знания (преступные)"] }
];
const text = value => typeof value === "string" ? value.trim() : "";
const keyFor = value => text(value).toLocaleLowerCase("ru-RU").replaceAll("ё", "е");

function validSkills(skills) {
  return Array.isArray(skills) && skills.length === 4 && skills.every(skill => text(skill)) &&
    new Set(skills.map(keyFor)).size === 4;
}

export function startingProficiency(draft) {
  const choice = draft.startingProficiency;
  if (choice === undefined || choice === "later") return { value: null };
  const template = bookProficiencies.find(entry => entry.key === choice);
  if (template) return { value: { name: template.name, rank: 1, skills: [...template.skills] } };
  if (choice === "custom" && text(draft.customProficiencyName) && validSkills(draft.customProficiencySkills)) {
    return { value: { name: text(draft.customProficiencyName), rank: 1, skills: draft.customProficiencySkills.map(text) } };
  }
  return { value: null, error: choice === "custom" ?
    "Укажите название своего Умения и четыре разных навыка." : "Выберите стартовое Умение или отложите выбор до решения с Мастером." };
}

export function proficiencySkills(actor) {
  const entries = actor?.getFlag?.("hk-rpg", "proficiencies");
  if (!Array.isArray(entries)) return [];
  const skills = new Map();
  for (const entry of entries) {
    if (!text(entry?.name) || ![1, 2, 3].includes(entry.rank) || !validSkills(entry.skills)) continue;
    for (const name of entry.skills) {
      const key = keyFor(name);
      const prior = skills.get(key);
      skills.set(key, { key, name: prior?.name ?? text(name), rank: Math.min(3, (prior?.rank ?? 0) + entry.rank) });
    }
  }
  return [...skills.values()];
}
