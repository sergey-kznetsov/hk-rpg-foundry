/* MP-09-A: refuse duplicate or unaccounted item artwork. */
export function itemArtErrors(registry,batches,trackedPaths,readHash){
 const errors=[], paths=new Map(),hashes=new Map(),current=new Map(),pending=new Set(),registryPaths=new Set();
 const fail=(reason,detail)=>errors.push({reason,detail});
 const isItemImage=p=>/^assets\/items\//i.test(p)&&/\.(webp|png|jpe?g|gif|svg|avif)$/i.test(p);
 const track=new Map();
 for(const p of trackedPaths.filter(isItemImage)){
  const key=p.toLowerCase();
  if(track.has(key))fail("duplicate-tracked-path",p);
  track.set(key,p);
 }
 const register=(e,origin,approved)=>{
  if(!e.contentId||!e.path||!isItemImage(e.path)||!(/^[a-f0-9]{64}$/).test(e.sha256??"")){fail("invalid-asset-metadata",e.contentId);return;}
  const key=e.path.toLowerCase(),prev=paths.get(key);
  if(prev&&(prev.path!==e.path||prev.contentId!==e.contentId||prev.sha256!==e.sha256))fail("conflicting-path",e.path);
  else if(!prev)paths.set(key,e);
  const hp=hashes.get(e.sha256);
  if(hp&&(hp.contentId!==e.contentId||(hp.path&&hp.path!==e.path)))fail("duplicate-image-bytes",e.contentId);
  else if(!hp||!hp.path)hashes.set(e.sha256,e);
  if(approved){
   const cp=current.get(e.contentId);
   if(cp&&(cp.sha256!==e.sha256||cp.path!==e.path))fail("multiple-active-icons",e.contentId);
   else current.set(e.contentId,e);
  }
  if(origin==="registry"){
   if(registryPaths.has(key))fail("duplicate-registry-path",e.path);
   registryPaths.add(key);
  }
 };
 for(const a of registry.assets??[]){
  if(a.kind==="icon"&&isItemImage(a.path??""))register(a,"registry",a.visualReviewStatus==="APPROVED");
 }
 for(const b of batches??[]){
  if(b.visualReviewStatus!=="APPROVED")continue;
  for(const e of b.entries??[]){
   if(pending.has(e.contentId))fail("duplicate-approved-content-id",e.contentId);
   pending.add(e.contentId);
   if(!(/^[a-f0-9]{64}$/).test(e.sha256??""))fail("invalid-approval-hash",e.contentId);
   const hp=hashes.get(e.sha256);
   if(hp&&(hp.contentId!==e.contentId||(e.path&&hp.path&&hp.path!==e.path)))fail("duplicate-image-bytes",e.contentId);
   else if(!hp)hashes.set(e.sha256,e);
   const cp=current.get(e.contentId);
   if(cp&&cp.sha256!==e.sha256)fail("conflicting-active-approval",e.contentId);
   if(["COMMITTED","LINKED","VERIFIED","PUBLISHED"].includes(b.publicationStatus)||b.linked){
    register(e,"approval",true);
   }
  }
 }
 for(const [key,e] of paths){
  if(track.get(key)!==e.path){fail("missing-tracked-image",e.path);continue;}
  try{if(readHash(e.path)!==e.sha256)fail("image-hash-mismatch",e.path);}
  catch{fail("unreadable-image",e.path);}
 }
 for(const [key,p] of track)if(!paths.has(key))fail("unaccounted-item-image",p);
 return errors;
}
