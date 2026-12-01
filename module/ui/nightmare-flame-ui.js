/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 p.40: visible Nightmare flame is voluntary, and requires Essence.
// This operation writes exactly one flag on the owning embedded Path.
import {planNightmareFlameToggle} from "../mechanics/mystic-path-passives.js";
export async function toggleNightmareFlame(actor,path){
 if(!actor?.isOwner||!path||path.parent?.uuid!==actor.uuid){
  ui.notifications.warn("Изменять пламя может только владелец жука на его Пути Кошмаров.");
  return null;
 }
 const before=planNightmareFlameToggle(actor,path);
 if(!before.allowed){
  ui.notifications.warn("Пламя Кошмаров нельзя переключить: "+before.reason);
  return null;
 }
 const current=planNightmareFlameToggle(actor,path);
 if(!actor.isOwner||path.parent?.uuid!==actor.uuid||
    !current.allowed||current.nextRequested!==before.nextRequested||
    current.essence!==before.essence||
    current.frightBonus!==before.frightBonus){
  ui.notifications.warn("Состояние Пути или Сущности изменилось. Повторите действие.");
  return null;
 }
 try{
  await path.update(current.update);
  ui.notifications.info(current.nextRequested?
   "Пламя Кошмаров стало видимым. Жуть повышена по Рангу.":
   "Пламя Кошмаров скрыто. Бонус Жути выключен.");
  actor.sheet?.render(false);
  return current;
 }catch(error){
  console.error("HKRPG | Nightmare flame toggle failed",error);
  ui.notifications.error("Не удалось сохранить видимость пламени Кошмаров.");
  return null;
 }
}
