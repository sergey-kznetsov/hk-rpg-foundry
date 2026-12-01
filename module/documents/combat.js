/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Foundry VTT 13 Combat Tracker initiative: sum Grace d6, NOT default d20.
// Route native tracker / roll-all / roll-NPC controls through HK's recorded
// initiative workflow, preserving token identity and ownership.
export class HKCombat extends Combat {
 async rollInitiative(ids,options={}){
  if(game.combat?.id!==this.id){
   ui.notifications.warn("Фарлум: откройте сражение для инициативы на активной сцене.");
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
   if(game.combat?.id!==this.id||!combatant.isOwner||!combatant.actor.isOwner){
    ui.notifications.warn("Фарлум: сражение или права изменились; повторите бросок.");
    break;
   }
   const sourceToken=canvas?.tokens?.get?.(combatant.tokenId) ??
    combatant.token?.object??null;
   const safeToken=sourceToken?.actor?.uuid===combatant.actor.uuid?sourceToken:null;
   try{
    const outcome=await game.hk?.rollInitiative?.(combatant.actor,{
     sourceToken:safeToken,combatantOverride:combatant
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
