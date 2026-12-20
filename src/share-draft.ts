export type ShareDraft = {id:string;createdAt:number;title:string;body:string;link:string;files:File[];warnings:string[]};
const DB_NAME="familydesk-shares", STORE="drafts", TTL=24*60*60*1000;
async function db():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"id"})};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function transact<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const d=await db();
 try{return await new Promise<T>((resolve,reject)=>{
   const tx=d.transaction(STORE,mode);let result:T;
   const req=operation(tx.objectStore(STORE));
   req.onsuccess=()=>{result=req.result};
   tx.oncomplete=()=>resolve(result);
   tx.onerror=()=>reject(tx.error);
   tx.onabort=()=>reject(tx.error||new Error("Storage transaction aborted"));
 });}finally{d.close()}
}
export async function getSharedDraft(id:string|null):Promise<ShareDraft|null>{
 if(!("indexedDB" in globalThis))return null;
 if(id){
  const record=await transact<ShareDraft|undefined>("readonly",s=>s.get(id));
  if(!record)return null;
  if(record.createdAt<Date.now()-TTL){await removeSharedDraft(record.id);return null}
  return record;
 }
 const records=await transact<ShareDraft[]>("readonly",s=>s.getAll());
 const expires=Date.now()-TTL;
 for(const r of records)if(r.createdAt<expires)await removeSharedDraft(r.id);
 return records.filter(r=>r.createdAt>=expires).sort((a,b)=>b.createdAt-a.createdAt)[0]||null;
}
export function saveSharedDraft(record:ShareDraft){return transact("readwrite",s=>s.put(record))}
export function removeSharedDraft(id:string){return transact("readwrite",s=>s.delete(id))}
