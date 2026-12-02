import test from "node:test";
import assert from "node:assert/strict";
import {foundryBinding,installMissingFoundryBindings,registerSystemSheet,rootElement,addDirectoryButton} from "../module/foundry-compat.js";
test("V14 resolves documented namespaced APIs without replacing existing globals",()=>{
 const Actor=class{},Sheet=class{},Dialog=class{},Roll=class{},legacy=class{};
 const env={Actor:legacy,foundry:{documents:{Actor},appv1:{sheets:{ActorSheet:Sheet},api:{Dialog}},dice:{Roll}}};
 assert.equal(foundryBinding("Actor",env),Actor);
 const added=installMissingFoundryBindings(env);
 assert.equal(env.Actor,legacy);
 assert.equal(env.ActorSheet,Sheet);
 assert.equal(env.Dialog,Dialog);
 assert.equal(env.Roll,Roll);
 assert(added.includes("ActorSheet")&&!added.includes("Actor"));
 assert.equal(installMissingFoundryBindings(env).length,0);
});
test("V13 legacy and V14 documented registry both preserve default system sheet names",()=>{
 const calls=[],Actor=class{},Sheet=class{};
 const env={foundry:{documents:{Actor},applications:{apps:{DocumentSheetConfig:{registerSheet:(...args)=>calls.push(args)}}}}};
 registerSystemSheet("Actor",Sheet,["bug"],env);
 assert.deepEqual(calls,[[Actor,"hk-rpg",Sheet,{types:["bug"],makeDefault:true}]]);
 const old={Actors:{registerSheet:(...args)=>calls.push(args)}};
 registerSystemSheet("Actor",Sheet,["bug"],old);
 assert.deepEqual(calls[1],["hk-rpg",Sheet,{types:["bug"],makeDefault:true}]);
 assert.throws(()=>registerSystemSheet("Actor",Sheet,["bug"],{}),/unsupported/);
});
test("native and jQuery-style directory hooks share one button and click handler",()=>{
 const rows=[],host={querySelector:s=>rows.find(r=>"."+r.className===s),append:b=>rows.push(b),
  ownerDocument:{createElement:()=>({addEventListener:(type,fn)=>{if(type==="click")host.click=fn}})}};
 const root={querySelector:s=>s===".directory-header"?host:host.querySelector(s)};
 let clicks=0;
 const options={className:"hk-test",label:"Test",callback:()=>clicks++};
 assert.equal(rootElement([root]),root);
 assert.equal(addDirectoryButton(root,options),true);
 assert.equal(addDirectoryButton([root],options),false);
 assert.equal(rows[0].textContent,"Test");host.click();assert.equal(clicks,1);
});
