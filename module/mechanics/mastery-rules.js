/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 pp.45–46: examples, not mandatory fixed masteries.
// Explicit GM activation avoids silently doubling existing manual bonuses.
const norm=v=>typeof v==="string"?v.trim().toLocaleLowerCase("ru-RU").replaceAll("ё","е"):"";
const flag=a=>a?.getFlag?.("hk-rpg","proficiencies")??a?.flags?.["hk-rpg"]?.proficiencies??[];
const examples=Object.freeze({
 "этичность":{key:"etiquette",description:"Один раз за сцену не учитывать неудачную социальную проверку, влияющую на положение жука.",limit:1,period:"сцена"},
 "обман":{key:"deception",description:"+1 к проверке против жука, которого уже успешно обманывали."},
 "интуиция":{key:"intuition",description:"При успешной проверке — правдивый ответ Мастера на вопрос о другом жуке."},
 "медицина":{key:"medicine",description:"За 1 Выносливость проверка Медицины для реанимации погибшего за последние два раунда; при успехе жив, без сознания."},
 "уход за снаряжением":{key:"care",description:"Во время ухода в лагере +1 Качество одного выбранного оружия, щита или инструмента до следующего отдыха."},
 "уход за оружием":{key:"care",description:"Во время ухода в лагере +1 Качество одного выбранного оружия, щита или инструмента до следующего отдыха."},
 "восприятие":{key:"perception",description:"Чувство вибрации, обоняние и обзор до 2 клеток.",senseRange:2},
 "атлетика":{key:"athletics",description:"+2 к базовой Нагрузке.",carry:2},
 "выживание":{key:"survival",description:"+1 к запасу Припасов (или появление запаса); бросок кости для получения базового снаряжения.",supplies:1}
});
const exampleFor=skill=>Object.hasOwn(examples,norm(skill))?examples[norm(skill)]:null;
function validRows(a){
 const rows=flag(a);
 if(!Array.isArray(rows)||rows.some(p=>!norm(p?.name)||![1,2,3].includes(p.rank)||!Array.isArray(p.skills)||p.skills.length!==4||p.skills.some(s=>!norm(s))||new Set(p.skills.map(norm)).size!==4||
 (p.mastery!=null&&(!norm(p.mastery)||p.rank!==3||!p.skills.some(s=>norm(s)===norm(p.mastery))))||
 (p.masteryRule!==undefined&&(p.masteryRule!=="book-example"||!exampleFor(p.mastery))))||new Set(rows.map(p=>norm(p.name))).size!==rows.length)return null;
 return rows;
}
export function masteryProfiles(actor){
 if(actor?.system?.kind!=="character")return [];
 const rows=validRows(actor);if(!rows)return [];
 const active=new Set();
 return rows.filter(p=>p.rank===3&&norm(p.mastery)).map(p=>{
  const rule=exampleFor(p.mastery);
  const selected=p.masteryRule==="book-example"&&Boolean(rule);
  const duplicate=selected&&active.has(rule.key);
  if(selected)active.add(rule.key);
  return {name:p.name,mastery:p.mastery,key:rule?.key??null,example:rule?.description??null,selected,active:selected&&!duplicate,duplicate,
   label:duplicate?"Книжный бонус уже учтён":selected?(rule.carry?"Автоматически: "+rule.description:rule.supplies?"Максимум Припасов +1; получение предмета вручную":rule.senseRange?"Чувства: "+rule.description:"Условия и применение подтверждает Мастер"):"Особый бонус определяет Мастер",
   carry:selected&&!duplicate?rule.carry??0:0,supplies:selected&&!duplicate?rule.supplies??0:0,senseRange:selected&&!duplicate?rule.senseRange??0:0,limit:selected&&!duplicate?rule.limit??null:null,period:selected&&!duplicate?rule.period??null:null};
 });
}
export function masteryBonuses(actor){
 const rows=masteryProfiles(actor).filter(x=>x.active);
 return {carry:rows.reduce((n,r)=>n+r.carry,0),supplies:rows.reduce((n,r)=>n+r.supplies,0),senseRange:Math.max(0,...rows.map(r=>r.senseRange))};
}
export function planMasteryExample(actor,name,mastery){
 if(actor?.isOwner!==true||actor.system?.kind!=="character")return {ok:false,reason:"not-owned-character"};
 const rows=validRows(actor),row=rows?.find(p=>norm(p.name)===norm(name)&&norm(p.mastery)===norm(mastery));
 const example=exampleFor(mastery);
 if(!row||row.rank!==3||!example||row.masteryRule!==undefined||masteryProfiles(actor).some(p=>p.active&&p.key===example.key))return {ok:false,reason:"mastery-example-unavailable"};
 return {ok:true,example:example.description,updates:{"flags.hk-rpg.proficiencies":rows.map(p=>p===row?{...p,masteryRule:"book-example"}:p)}};
}
