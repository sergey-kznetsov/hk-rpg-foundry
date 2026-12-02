/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Foundry V13/V14 compatibility layer. ApplicationV1 is documented in V14.
// Preserve existing sheets, callbacks and data models; never patch prototypes.
const paths=Object.freeze({
 Actor:["documents","Actor"],Item:["documents","Item"],Combat:["documents","Combat"],
 Combatant:["documents","Combatant"],Folder:["documents","Folder"],
 ChatMessage:["documents","ChatMessage"],JournalEntry:["documents","JournalEntry"],
 ActorSheet:["appv1","sheets","ActorSheet"],ItemSheet:["appv1","sheets","ItemSheet"],
 Dialog:["appv1","api","Dialog"],Application:["appv1","api","Application"],
 FormApplication:["appv1","api","FormApplication"],
 Actors:["documents","collections","Actors"],Items:["documents","collections","Items"],
 Roll:["dice","Roll"],TextEditor:["applications","ux","TextEditor"],
 renderTemplate:["applications","handlebars","renderTemplate"],loadTemplates:["applications","handlebars","loadTemplates"],
 fromUuid:["utils","fromUuid"],fromUuidSync:["utils","fromUuidSync"]
});
export function foundryBinding(name,env=globalThis){
 const path=paths[name];
 const value=path?.reduce((o,k)=>o?.[k],env.foundry);
 return value??env[name];
}
// Bridge legacy call sites only when the core did not expose a global alias.
// Existing V13 globals and test mocks are untouched.
export function installMissingFoundryBindings(env=globalThis){
 const installed=[];
 for(const name of Object.keys(paths)){
  if(name in env)continue;
  const value=foundryBinding(name,env);
  if((typeof value!=="function"&&typeof value!=="object")||value===null)continue;
  Object.defineProperty(env,name,{value,writable:true,configurable:true,enumerable:false});
  installed.push(name);
 }
 return installed;
}
export function registerSystemSheet(documentName,sheet,types,env=globalThis){
 const document=foundryBinding(documentName,env);
 const registry=env.foundry?.applications?.apps?.DocumentSheetConfig;
 const options={types,makeDefault:true};
 if(document&&typeof registry?.registerSheet==="function"){
  // Keep the core sheet available for diagnostics/recovery. The system sheet
  // is the new default; existing hk-rpg.<Class> selections remain stable.
  registry.registerSheet(document,"hk-rpg",sheet,options);
  return;
 }
 const collection=foundryBinding(documentName==="Actor"?"Actors":"Items",env);
 if(typeof collection?.registerSheet!=="function")throw Error("HKRPG: unsupported sheet registration API");
 collection.registerSheet("hk-rpg",sheet,options);
}
export function rootElement(html){
 return typeof html?.querySelector==="function"?html:html?.[0]??null;
}
// ActorDirectory V2 and V1 render hooks can supply native or jQuery roots.
export function addDirectoryButton(html,{className,label,callback}){
 const root=rootElement(html);
 const host=root?.matches?.(".directory-header")?root:root?.querySelector?.(".directory-header");
 if(!host||root.querySelector?.("."+className)||host.querySelector?.("."+className))return false;
 const button=host.ownerDocument?.createElement?.("button");
 if(!button)return false;
 button.type="button";button.className=className;button.textContent=label;
 button.addEventListener("click",callback);host.append(button);
 return true;
}
installMissingFoundryBindings();
