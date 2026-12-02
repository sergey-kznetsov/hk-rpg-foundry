import {foundryBinding} from "../foundry-compat.js";
/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Foundry VTT 13 Combat Tracker initiative: sum Grace d6, NOT default d20.
// Route native tracker / roll-all / roll-NPC controls through HK's recorded
// initiative workflow, preserving token identity and ownership.
import {linkedCombatSceneId,combatMatchesSelection} from "../mechanics/group-initiative-combat.js";
export class HKCombat extends (foundryBinding("Combat")) {
 async rollInitiative(ids,options={}){
  const stillViewed=()=>Boolean(
   (game.combats?.viewed?.id===this.id||game.combat?.id===this.id)&&
   canvas?.scene?.id&&
   (!linkedCombatSceneId(this)||linkedCombatSceneId(this)===canvas.scene.id)
  );
  if(!stillViewed()){
   ui.notifications.warn("Фарлум: выберите сражение на текущей сцене в трекере боя.");
   return this;
  }
  const idsList=Array.isArray(ids)?ids:[ids];
  const seen=new Set();
  for(const id of idsList){
   if(typeof id!=="string"||seen.has(id))continue;
   seen.add(id);
   const combatant=this.combatants?.get?.(id) ??
    Array.from(this.combatants??[]).find(c=>c.id===id);
   if(!combatant?.actor?.uuid||!combatant?.isOwner||!combatant.actor.isOwner){
    ui.notifications.warn("Фарлум: нет доступного участника или прав для броска инициативы.");
    continue;
   }
   if(combatant.initiative!==null&&combatant.initiative!==undefined){
    const confirm=await Dialog.confirm({
     title:"Повторный бросок инициативы",
     content:"<p>Инициатива жука <b>"+String(combatant.name??combatant.actor.name).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))+
      "</b> уже равна "+Number(combatant.initiative)+
      ". Подтвердите её перезапись. Отмена не меняет инициативу.</p>",
     defaultYes:false
    });
    if(!confirm)continue;
   }
   if(!stillViewed()||!combatant.isOwner||!combatant.actor.isOwner){
    ui.notifications.warn("Фарлум: сражение или права изменились; повторите бросок.");
    break;
   }
   const sourceToken=canvas?.tokens?.get?.(combatant.tokenId) ??
    combatant.token?.object??null;
   const safeToken=sourceToken?.actor?.uuid===combatant.actor.uuid?sourceToken:null;
   if(!safeToken||!combatMatchesSelection(this,canvas.scene.id,[safeToken])){
    ui.notifications.warn("Фарлум: токен участника отсутствует на текущей сцене; инициатива не изменена.");
    continue;
   }
   try{
    const outcome=await game.hk?.rollInitiative?.(combatant.actor,{
     sourceToken:safeToken,combatantOverride:combatant,combatOverride:this,
     saveGuard:stillViewed
    });
    if(!outcome?.saved)ui.notifications.warn(
     "Фарлум: инициатива не подтверждена в трекере. Проверьте участника.");
   }catch(error){
    console.error("HKRPG | tracker initiative failed",error);
    ui.notifications.error("Фарлум: бросок инициативы не сохранён. Проверьте трекер.");
    break;
   }
  }
  return this;
 }
}
