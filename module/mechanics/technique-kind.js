/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Preserve historical art/spell document types while separating path/NPC
// abilities from actually learnable, preparable Arts and Mysteries.
export function isStandaloneTechnique(item){
  return (item?.type==="art"||item?.type==="spell")&&
    !["pathAbility","npcAbility"].includes(item.system?.techniqueKind);
}
export function preparedTechniques(items){
  return Array.from(items??[]).filter(i=>isStandaloneTechnique(i)&&i.system?.prepared===true);
}
export function techniqueKindLabel(item){
  if(item?.system?.techniqueKind==="pathAbility")return "Способность Пути";
  if(item?.system?.techniqueKind==="npcAbility")return "Способность НИПа";
  return item?.type==="spell"?"Тайна":"Искусство";
}
