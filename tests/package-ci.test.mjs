/* MP-03: regression ZIP check must not race publication or accept stale archives. */
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,existsSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
const python=process.env.PYTHON || (process.platform==="win32"?"python":"python3");
function fixture(fn){
 const root=mkdtempSync(join(tmpdir(),"hk-zip-test-"));
 try{
  mkdirSync(join(root,"scripts"));
  copyFileSync(new URL("../scripts/package_system.py",import.meta.url),join(root,"scripts/package_system.py"));
  writeFileSync(join(root,"system.json"),JSON.stringify({version:"0.4.50",download:"https://raw.githubusercontent.com/sergey-kznetsov/hk-rpg-foundry/main/dist/hk-rpg-0.4.50.zip"}));
  writeFileSync(join(root,"template.json"),"{}");writeFileSync(join(root,"LICENSE"),"test");
  execFileSync("git",["init","-q"],{cwd:root});execFileSync("git",["add","system.json","template.json","LICENSE"],{cwd:root});
  const run=(...args)=>spawnSync(python,["scripts/package_system.py",...args],{cwd:root,encoding:"utf8"});
  fn({root,run,zip:join(root,"dist/hk-rpg-0.4.50.zip")});
 }finally{rmSync(root,{recursive:true,force:true});}
}
test("a missing ZIP on an explicit version increase is locally built and checked",()=>fixture(({run,zip})=>{
 const result=run("--check","--previous-version","0.4.49");
 assert.equal(result.status,0,result.stderr);assert(existsSync(zip));
 assert.match(result.stdout,/New version: building missing ZIP/);
 assert.equal(run("--check").status,0);
}));
test("offline candidate is built and checked separately from the published ZIP",()=>fixture(({run,zip})=>{
 const shelf=mkdtempSync(join(tmpdir(),"hk-candidate-"));
 try {
  const path=join(shelf,"hk-rpg-0.4.51.zip");
  const options=["--candidate",path,"--candidate-version","0.4.51"];
  const result=run(...options);
  assert.equal(result.status,0,result.stderr);
  assert(existsSync(path));
  assert.equal(existsSync(zip),false);
  assert.equal(run("--check",...options).status,0);
  assert.notEqual(run(...options).status,0);
 } finally { rmSync(shelf,{recursive:true,force:true}); }
}));
test("missing same-version or older-version ZIP and strict PR check fail",()=>fixture(({run,zip})=>{
 for(const args of [["--check"],["--check","--previous-version","0.4.50"],["--check","--previous-version","0.4.51"]]){
  assert.notEqual(run(...args).status,0);assert(!existsSync(zip));
 }
}));
test("an existing stale archive is never overwritten by regression even during a version bump",()=>fixture(({root,run,zip})=>{
 assert.equal(run().status,0);
 writeFileSync(join(root,"template.json"),'{"changed":true}');
 const result=run("--check","--previous-version","0.4.49");
 assert.notEqual(result.status,0);assert.match(result.stderr,/outdated package file/);assert(existsSync(zip));
}));
