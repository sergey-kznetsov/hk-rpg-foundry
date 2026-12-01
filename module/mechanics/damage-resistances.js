/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
/* Book RUS v1.8 pp.25, 27, 97: source-verified Vulnerability +1 damage
 * that cannot be Soaked, Resilient +4 soak dice, Resistant armor confers
 * the matching resistance. No D&D-like double/half damage is invented. */
import {modifiedArmorStats} from "./equipment-modifications.js";
import {describeDamageTags,matchesDamageTag} from "./damage-tags.js";
const sourceTrait=(actor,id)=>Array.from(actor?.items??[]).filter(item=>item?.type==="trait"&&
 item?.system?.traitSpec?.sourceId===id);
export function previewDamageResistances(actor={}, {category="physical",subtype="",armor=null}={}){
 const tags=describeDamageTags({category,subtype});
 const traitsAllowed=!["npc","creature"].includes(actor?.system?.kind);
 const resilient=traitsAllowed?sourceTrait(actor,"trait-src-131"):[];
 const vulnerable=traitsAllowed?sourceTrait(actor,"trait-src-109"):[];
 const chosen=items=>items.map(item=>String(item?.system?.traitSelection?.choice??"").trim())
   .filter(Boolean);
 const chosenResilient=chosen(resilient),chosenVulnerable=chosen(vulnerable);
 const matchedResilient=chosenResilient.some(t=>matchesDamageTag(t,tags));
 const matchedVulnerable=chosenVulnerable.some(t=>matchesDamageTag(t,tags));
 const armorReady=armor?.equipped===true&&
   Number.isFinite(Number(armor?.defense?.durability?.value))&&
   Number(armor.defense.durability.value)>0;
 const resistantArmorType=armorReady?modifiedArmorStats(armor).resistantDamageType:null;
 const armorMatched=Boolean(resistantArmorType)&&matchesDamageTag(resistantArmorType,tags);
 // Two sources of THE SAME named 4d6 resistance are not counted twice.
 const resistanceDice=(matchedResilient||armorMatched)?4:0;
 return {
  ...tags,resistanceDice,matchedResilient,matchedResistantArmor:armorMatched,
  vulnerabilityExtra:matchedVulnerable?1:0,
  selectedResistantTypes:chosenResilient,
  selectedVulnerableTypes:chosenVulnerable,
  armorResistantType:resistantArmorType??null,
  duplicateResistanceSuppressed:matchedResilient&&armorMatched,
  manualStatusResistance:matchedResilient,
  writeOperations:0,rolledDice:0
 };
}
export function damageAfterVulnerability(ordinaryFinalDamage=0,preview={}){
 if(!Number.isSafeInteger(ordinaryFinalDamage)||ordinaryFinalDamage<0)return null;
 // "When damage is dealt" applies only after the actual damage survived soak;
 // this one point is explicitly unsoakable and therefore added afterward.
 return ordinaryFinalDamage+(ordinaryFinalDamage>0&&preview.vulnerabilityExtra===1?1:0);
}
