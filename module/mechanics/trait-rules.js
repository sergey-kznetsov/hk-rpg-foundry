/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 14, 17. Explicit source metadata only; names alone are not evidence.
export function mechanicalSize(system={}){
  const key=String(system.meta?.size??system.builder?.sizeTemplate??"medium").trim().toLowerCase();
  if(["small","мелкий","маленький","s"].includes(key))return "small";
  if(["large","большой","l"].includes(key))return "large";
  if(["medium","средний","m"].includes(key))return "medium";
  return null;
}
export function traitHunger(item,actorSystem={}){
  const raw=item?.system?.hunger;
  const hunger=Number.isFinite(Number(raw))?Number(raw):0;
  // Only the canonical +2 seed is dynamic. Preserve explicitly edited values
  // and do not infer a size for nonstandard statblocks.
  if(item?.type!=="trait"||item.system?.traitRuleKey!=="size-slam"||hunger!==2||
    ["npc","creature"].includes(actorSystem.kind))return hunger;
  return {small:1,medium:2,large:3}[mechanicalSize(actorSystem)]??hunger;
}
export function traitCombatModifiers(items,{heart,heartMax}={}){
  const keys=new Set(Array.from(items??[]).filter(i=>i.type==="trait").map(i=>i.system?.traitRuleKey));
  const valid=heart!==null&&heart!==undefined&&heartMax!==null&&heartMax!==undefined&&
    Number.isFinite(Number(heart))&&Number.isFinite(Number(heartMax))&&Number(heartMax)>0;
  const wounded=valid&&Number(heart)<Number(heartMax)&&keys.has("civilized");
  const desperate=valid&&Number(heart)<=1&&keys.has("desperate");
  return {attackDice:wounded?-1:0,statDice:wounded?-1:0,soakDice:desperate?2:0,speed:desperate?2:0};
}
