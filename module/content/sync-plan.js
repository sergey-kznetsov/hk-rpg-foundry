/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// Pure, conservative three-way merge. No Foundry globals.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o??{},k);
const clone=x=>JSON.parse(JSON.stringify(x));
const safeKey=k=>!["__proto__","constructor","prototype"].includes(k)&&!k.includes(".")&&!k.startsWith("-=");
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export const equal=(a,b)=>{
  if(a===b)return true;
  if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
  if(record(a)&&record(b))return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>own(b,k)&&equal(a[k],b[k]));
  return false;
};
export function flatten(value,prefix="",out={}){
  if(record(value)){
    for(const [k,v] of Object.entries(value)){
      if(!safeKey(k))throw new Error("Unsafe content key: "+k);
      flatten(v,prefix?prefix+"."+k:k,out);
    }
  }else if(prefix&&value!==undefined)out[prefix]=clone(value);
  return out;
}
export function readPath(obj,path){
  let current=obj;
  for(const key of path.split(".")){
    if(!own(current,key))return {exists:false};
    current=current[key];
  }
  return {exists:true,value:current};
}
export function sourceKey(doc,source="content"){
  return [doc.type??"bug",doc.system?.source||doc.system?.meta?.source||doc.system?.kind||source,doc.name].join(":");
}
export function parseBaseline(value){
  if(value===undefined||value===null||value==="")return {};
  const data=JSON.parse(value);
  if(!record(data)||Object.keys(data).some(p=>p.split(".").some(k=>!safeKey(k))))throw new Error("Invalid HKRPG sync baseline");
  return data;
}
export function protectedPath(path){
  return /^(system\.(pools\.[^.]+\.value|meta\.marks\.value|meta\.notes|combat|effective|derived|builder|token|profile\.(appearance|history|backstory|drive|helps|hinders)))(\.|$)/.test(path)
    || /^(system\.(quantity|equipped|attuned|prepared|traitSelection|stacks|duration|notes|defense\.durability\.value))(\.|$)/.test(path);
}
export function managedFields(seed){
  const payload={};
  if(seed.system)payload.system=seed.system;
  if(typeof seed.img==="string"&&seed.img)payload.img=seed.img;
  if(seed.prototypeToken?.texture?.src)payload.prototypeToken={texture:{src:seed.prototypeToken.texture.src}};
  return Object.fromEntries(Object.entries(flatten(payload)).filter(([p])=>!protectedPath(p)));
}
// No deletion: removed source fields remain in the world pending explicit resolution.
export function planMerge(current,seed,baseline={},legacy={}){
  const incoming=managedFields(seed),patch={},next={...baseline},conflicts=[];
  for(const [path,value] of Object.entries(incoming)){
    const actual=readPath(current,path);
    if(actual.exists&&equal(actual.value,value)){next[path]=value;continue;}
    const known=own(baseline,path)?baseline:legacy;
    const had=own(known,path);
    if((!actual.exists&&!had)||(actual.exists&&had&&equal(actual.value,known[path]))){
      patch[path]=value;next[path]=value;
    }else{
      conflicts.push({path,current:actual.value,previous:had?known[path]:undefined,incoming:value});
      if(had)next[path]=known[path];
    }
  }
  return {patch,baseline:next,conflicts};
}
export function matchManaged(documents,key,seed){
  const exact=documents.filter(d=>d.key===key);
  if(exact.length===1)return {kind:"existing",document:exact[0]};
  if(exact.length>1)return {kind:"conflict",reason:"duplicate-source-key"};
  if(documents.some(d=>d.raw.name===seed.name&&d.raw.type===(seed.type??"bug")))return {kind:"conflict",reason:"unmanaged-same-name"};
  return {kind:"create"};
}
export function indexSeeds(seeds){
  const seen=new Set();
  for(const seed of seeds){
    const key=sourceKey(seed);
    if(!seed.name||seen.has(key))throw new Error("Duplicate or invalid seed: "+key);
    seen.add(key);
  }
  return seeds;
}
export function newManagedData(seed,key=sourceKey(seed)){
  const data=clone(seed);
  delete data._id;
  delete data.items;
  data.flags={...(data.flags??{}),"hk-rpg":{...(data.flags?.["hk-rpg"]??{}),sourceKey:key,sourceSynced:true,syncBaseline:JSON.stringify(managedFields(seed))}};
  return data;
}
