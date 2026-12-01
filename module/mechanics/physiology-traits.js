/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp. 18–21. Runtime choices are separate from source metadata.
export function physiologyTraits(items,system={}){
 const active=Array.from(items??[]).filter(i=>i.type==="trait"&&i.system?.traitSpec?.section==="physiology");
 const has=key=>active.some(i=>i.system.traitRuleKey===key);
 const enabled=key=>active.some(i=>i.system.traitRuleKey===key&&i.system.traitSelection?.active===true);
 if(["npc","creature"].includes(system.kind))return {largeStomach:false,hibernating:false,osmoticAid:false,molting:false,carnivore:false,herbivore:false};
 return {largeStomach:has("large-stomach"),hibernating:enabled("hibernation"),osmoticAid:has("osmotic-aid"),molting:has("molting"),carnivore:has("carnivore"),herbivore:has("herbivore")};
}
export function dietaryRestriction(actor,category){
 const p=physiologyTraits(actor?.items,actor?.system);
 if(category==="plant"&&p.carnivore)return "plant-diet-restricted";
 if(category==="meat"&&p.herbivore)return "meat-diet-restricted";
 return null;
}
