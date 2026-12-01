/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8, pp. 8, 17, 122. The overlapping -50 boundary is treated as severe.
// Timing convention: evaluate sleep after the long-rest food cost.
// Half Soul recovery is a gain capped at the maximum, not a reset.
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
export function hungerState(satiety){
  const v=num(satiety);
  return {dead:v< -100,statPenalty:v<=-50&&v>=-100?-1:0,soulFraction:v<0?0.5:1,forageTwice:v<=-50&&v>=-100};
}
export function restFoodMinimum(items){
  return Array.from(items??[]).some(i=>i.type==="trait"&&["дикий","цивилизованный"].includes(String(i.name??"").trim().toLowerCase()))?5:10;
}
export function satietyRules(hunger,minimum=10,{largeStomach=false,hibernating=false}={}){
  return {max:Math.max(10,num(hunger)+(largeStomach?20:0)),loss:hibernating?5:Math.max(num(minimum,10),num(hunger))};
}
export function planRest({long=false,sleepActions=1,satiety=0,hunger=0,minimum=10,heart=0,heartMax=0,soul=0,soulMax=0,physiology={},mystic={},body={}}={}){
  const capacity=long?2:1, sleep=Math.max(0,Math.min(capacity,Math.floor(num(sleepActions))));
  const rules=satietyRules(hunger,minimum,physiology),before=num(satiety),after=long?before-rules.loss:before;
  const state=hungerState(after);
  if(hungerState(before).dead)return {blocked:true,reason:"dead"};
  const hpGain=state.dead?0:sleep*(1+(long&&after>=0?1:0))+(physiology.osmoticAid?1:0)+(body.softBody?2:0);
  const soulGain=state.dead||sleep===0?0:Math.ceil(Math.max(0,num(soulMax))*state.soulFraction);
  const h=num(heart),s=num(soul),maxSoul=Math.max(0,num(soulMax));
  const baseSoul=sleep&&!state.dead?Math.max(s,Math.min(maxSoul,s+soulGain)):s;
  const pale=!state.dead&&mystic.paleFuzz===true&&maxSoul>0;
  const glorySoulManual=pale&&baseSoul>=maxSoul;
  const finalSoul=pale&&!glorySoulManual?Math.min(maxSoul,baseSoul+1):baseSoul;
  return {blocked:false,satiety:after,loss:before-after,sleepActions:sleep,campActions:capacity,state,glorySoulManual,
    heart:hpGain>0&&!state.dead?Math.max(h,Math.min(num(heartMax),h+hpGain)):h,
    soul:finalSoul,
    attributeRecovery:!state.dead&&sleep>0&&after>=0?1:0,
    fullAttributeRecovery:!state.dead&&after>=0&&physiology.molting===true};
}
