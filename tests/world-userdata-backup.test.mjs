/* MP-03: offline Foundry User Data backup/restore regression checks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const script = fileURLToPath(new URL('../scripts/world_userdata_backup.py', import.meta.url));
function fixture(callback) {
  const root=mkdtempSync(join(tmpdir(),'hkrpg-world-backup-'));
  try {
    const source=join(root,'userdata');
    mkdirSync(join(source,'Data','worlds','test-world','data'),{recursive:true});
    mkdirSync(join(source,'Config'),{recursive:true});
    mkdirSync(join(source,'Data','systems','hk-rpg'),{recursive:true});
    mkdirSync(join(source,'Data','worlds','test-world','empty'),{recursive:true});
    writeFileSync(join(source,'Data','worlds','test-world','world.json'),'{"id":"test-world"}');
    writeFileSync(join(source,'Data','worlds','test-world','data','actors.db'),'\x00hello\xff','binary');
    writeFileSync(join(source,'Config','options.json'),'private config');
    writeFileSync(join(source,'Data','systems','hk-rpg','system.json'),'version');
    const archive=join(root,'saved.zip'), destination=join(root,'restored');
    const run=(...args)=>spawnSync(python,[script,...args],{encoding:'utf8'});
    callback({root,source,archive,destination,run});
  } finally { rmSync(root,{recursive:true,force:true}); }
}
const backup=(f)=>f.run('backup','--source',f.source,'--archive',f.archive,'--confirm-stopped');
const restore=(f)=>f.run('restore','--archive',f.archive,'--destination',f.destination,'--confirm-stopped');

test('full User Data backup verifies, restores data byte-for-byte, and keeps empty directories',()=>fixture(f=>{
  const b=backup(f);assert.equal(b.status,0,b.stderr);
  assert.match(b.stdout,/verified 4 files/);
  assert.equal(f.run('verify','--archive',f.archive).status,0);
  const r=restore(f);assert.equal(r.status,0,r.stderr);
  for(const name of ['Data/worlds/test-world/world.json','Data/worlds/test-world/data/actors.db','Config/options.json','Data/systems/hk-rpg/system.json']){
    assert.deepEqual(readFileSync(join(f.source,name)),readFileSync(join(f.destination,name)));
  }
  assert(existsSync(join(f.destination,'Data','worlds','test-world','empty')));
}));

test('backup and restore require explicit stopped-server acknowledgement',()=>fixture(f=>{
  assert.notEqual(f.run('backup','--source',f.source,'--archive',f.archive).status,0);
  assert(!existsSync(f.archive));
  assert.equal(backup(f).status,0);
  assert.notEqual(f.run('restore','--archive',f.archive,'--destination',f.destination).status,0);
  assert(!existsSync(f.destination));
}));

test('existing archive and destination cannot be overwritten',()=>fixture(f=>{
  assert.equal(backup(f).status,0);
  const archiveBefore=readFileSync(f.archive);
  assert.notEqual(backup(f).status,0);
  assert.deepEqual(readFileSync(f.archive),archiveBefore);
  mkdirSync(f.destination);writeFileSync(join(f.destination,'player-progress'),'DO NOT OVERWRITE');
  assert.notEqual(restore(f).status,0);
  assert.equal(readFileSync(join(f.destination,'player-progress'),'utf8'),'DO NOT OVERWRITE');
}));

test('refuses backup archive placed inside the source User Data',()=>fixture(f=>{
  const internal=join(f.source,'Data','worlds','test-world','backup.zip');
  const result=f.run('backup','--source',f.source,'--archive',internal,'--confirm-stopped');
  assert.notEqual(result.status,0);assert(!existsSync(internal));
}));

test('refuses symlink in source instead of following external private data',()=>fixture(f=>{
  symlinkSync(join(f.root,'outside'),join(f.source,'Data','worlds','test-world','escape'));
  const result=backup(f);assert.notEqual(result.status,0);
  assert.match(result.stderr,/link or special file/);
  assert(!existsSync(f.archive));
}));

test('refuses incomplete User Data rather than claiming a full backup',()=>fixture(f=>{
  rmSync(join(f.source,'Data','worlds'),{recursive:true,force:true});
  const result=backup(f);assert.notEqual(result.status,0);assert(!existsSync(f.archive));
}));

test('detects changed archive payload and refuses restore without touching destination',()=>fixture(f=>{
  assert.equal(backup(f).status,0);
  const alter=spawnSync(python,['-c',`import sys,zipfile,os,tempfile
p=sys.argv[1]
with zipfile.ZipFile(p) as z: content={n:z.read(n) for n in z.namelist()}
content['payload/Config/options.json']=b'corrupted data'
with zipfile.ZipFile(p,'w') as z:
 for n,b in content.items(): z.writestr(n,b)
`,f.archive],{encoding:'utf8'});
  assert.equal(alter.status,0,alter.stderr);
  assert.notEqual(f.run('verify','--archive',f.archive).status,0);
  assert.notEqual(restore(f).status,0);
  assert(!existsSync(f.destination));
}));

test('refuses traversal paths and extra ZIP entries on verify and restore',()=>fixture(f=>{
  assert.equal(backup(f).status,0);
  const change=spawnSync(python,['-c',`import zipfile,sys
with zipfile.ZipFile(sys.argv[1],'a') as z: z.writestr('../evil','unsafe')
`,f.archive],{encoding:'utf8'});
  assert.equal(change.status,0,change.stderr);
  assert.notEqual(f.run('verify','--archive',f.archive).status,0);
  assert.notEqual(restore(f).status,0);assert(!existsSync(join(f.root,'evil')));
}));

test('refuses an archive with unsupported symlink entry even if manifest is valid',()=>fixture(f=>{
  assert.equal(backup(f).status,0);
  const changed=spawnSync(python,['-c',`import sys,zipfile,stat
p=sys.argv[1]
with zipfile.ZipFile(p) as z:
 entries=[(i,z.read(i)) for i in z.infolist()]
with zipfile.ZipFile(p,'w') as z:
 for i,b in entries:
  if i.filename=='payload/Config/options.json': i.external_attr=(stat.S_IFLNK|0o777)<<16
  z.writestr(i,b)
`,f.archive],{encoding:'utf8'});
  assert.equal(changed.status,0,changed.stderr);
  assert.notEqual(f.run('verify','--archive',f.archive).status,0);
  assert.notEqual(restore(f).status,0);
}));

test('rejects a malicious traversal path included in manifest, not just extra ZIP entries',()=>fixture(f=>{
  assert.equal(backup(f).status,0);
  const changed=spawnSync(python,['-c',`import sys,zipfile,json
p=sys.argv[1]
with zipfile.ZipFile(p) as z: content={n:z.read(n) for n in z.namelist()}
manifest=json.loads(content['manifest.json'])
manifest['files'][0]['path']='../../world.json'
content['manifest.json']=json.dumps(manifest).encode()
with zipfile.ZipFile(p,'w') as z:
 for n,b in content.items():z.writestr(n,b)
`,f.archive],{encoding:'utf8'});
  assert.equal(changed.status,0,changed.stderr);
  assert.notEqual(f.run('verify','--archive',f.archive).status,0);
  assert.notEqual(restore(f).status,0);
  assert(!existsSync(f.destination));
}));

test('rejects relative paths rather than risking backup outside the intended folder',()=>fixture(f=>{
  assert.notEqual(f.run('backup','--source','userdata','--archive',f.archive,'--confirm-stopped').status,0);
  assert.notEqual(f.run('backup','--source',f.source,'--archive','saved.zip','--confirm-stopped').status,0);
  assert(!existsSync(f.archive));
}));


test('external SHA-256 pin prevents a replaced archive from passing verify or restore',()=>fixture(f=>{
  const result=backup(f);assert.equal(result.status,0,result.stderr);
  const digest=createHash('sha256').update(readFileSync(f.archive)).digest('hex');
  assert.match(result.stdout,new RegExp(digest));
  assert.equal(f.run('verify','--archive',f.archive,'--expected-sha256',digest).status,0);
  const other='0'.repeat(64);
  assert.notEqual(f.run('verify','--archive',f.archive,'--expected-sha256',other).status,0);
  const restored=f.run('restore','--archive',f.archive,'--destination',f.destination,'--confirm-stopped','--expected-sha256',other);
  assert.notEqual(restored.status,0);assert(!existsSync(f.destination));
  assert.equal(f.run('restore','--archive',f.archive,'--destination',f.destination,'--confirm-stopped','--expected-sha256',digest).status,0);
}));
