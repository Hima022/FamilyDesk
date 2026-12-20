import React,{useEffect,useRef,useState} from "react";
import {UserRound,LockKeyhole,Camera,Download,Trash2,Check,RefreshCw} from "lucide-react";
import {supabase} from "./supabase";
import * as api from "./api";
import type {Family} from "./api";

const PHOTO_BUCKET="familydesk-profile-photos";
const mimeTypes=["image/jpeg","image/png","image/webp"];
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
function checked<T>(r:{data:T,error:{message:string}|null}){if(r.error)throw new Error(r.error.message);return r.data}
function saveFile(blob:Blob,name:string){
 const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}

export function PrivateProfile({uid,email,family,families,onSaved}:{uid:string;email:string;family:Family;families:Family[];onSaved:()=>Promise<void>}){
 const [name,setName]=useState(family.displayName),[photo,setPhoto]=useState<Blob|null>(null),[photoUrl,setPhotoUrl]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const input=useRef<HTMLInputElement>(null);
 const path=uid+"/avatar";
 const photoStore=supabase.storage.from(PHOTO_BUCKET);
 useEffect(()=>{
  let cancelled=false;
  async function load(){
   try{
    const record=checked(await supabase.from("family_profiles").select("display_name").eq("user_id",uid).maybeSingle());
    if(!cancelled&&record?.display_name)setName(record.display_name);
    const files=checked(await supabase.storage.from(PHOTO_BUCKET).list(uid,{limit:10,search:"avatar"}));
    if(files?.some(f=>f.name==="avatar")){const b=checked(await supabase.storage.from(PHOTO_BUCKET).download(path));if(!cancelled)setPhoto(b)}
   }catch(e){if(!cancelled)setError(errorText(e))}
   finally{if(!cancelled)setLoading(false)}
  }
  setLoading(true);setPhoto(null);load();
  return()=>{cancelled=true};
 },[uid,path]);
 useEffect(()=>{if(!photo){setPhotoUrl("");return}const url=URL.createObjectURL(photo);setPhotoUrl(url);return()=>URL.revokeObjectURL(url)},[photo]);
 async function save(e:React.FormEvent){
  e.preventDefault();setBusy(true);setNotice("");setError("");
  try{checked(await supabase.rpc("save_my_profile",{p_display_name:name.trim()}));await onSaved();setNotice("Profile saved. Your future updates will use the new display name.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 async function upload(file:File|undefined){
  if(!file)return;
  setNotice("");setError("");
  if(!mimeTypes.includes(file.type)||file.size===0||file.size>2097152){setError("Choose a JPEG, PNG or WebP image of 2 MB or less.");return}
  setBusy(true);
  try{checked(await photoStore.upload(path,file,{upsert:true,contentType:file.type,cacheControl:"0"}));setPhoto(file);setNotice("Private profile photo saved.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 async function remove(){
  if(!window.confirm("Remove your private profile photo?"))return;
  setBusy(true);setError("");setNotice("");
  try{checked(await photoStore.remove([path]));setPhoto(null);setNotice("Profile photo removed.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 async function exportData(){
  setBusy(true);setError("");setNotice("");
  try{
   const profile=checked(await supabase.from("family_profiles").select("display_name,updated_at").eq("user_id",uid).maybeSingle());
   const exported:Array<{workspace:string;role:string;updates:api.Message[]}>=[];
   for(const space of checked(await supabase.from("family_workspaces").select("id,name,created_at"))??[]){
    const membership=families.find(f=>f.id===space.id);if(!membership)continue;
    let offset=0,updates:api.Message[]=[];
    for(;;){const page=await api.loadMessages(space.id,offset,100);updates.push(...page);if(page.length<100)break;offset+=page.length;}
    exported.push({workspace:space.name,role:membership.role,updates});
   }
   const result={format:"FamilyDesk data export",version:1,exportedAt:new Date().toISOString(),profile:{email,displayName:profile?.display_name??family.displayName,updatedAt:profile?.updated_at??null},workspaces:exported.map(w=>({...w,updates:w.updates.map(({filePath,...message})=>message)})),note:"Contains the messages you can access, plus attachment names and metadata. Files and profile photos are not included; download them separately."};
   saveFile(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}),"FamilyDesk-backup-"+new Date().toISOString().slice(0,10)+".json");
   setNotice("Backup downloaded. Keep this file private.");
  }catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 return <section className="profile-page">
  <div className="section-head"><div><h1>My profile</h1><p>Manage your own account and privacy.</p></div><span className="profile-private"><LockKeyhole size={15}/> Only you</span></div>
  {loading?<div className="fd-panel profile-loading"><RefreshCw className="spin"/> Loading your profile…</div>:<>
   {error&&<div className="error-bar" role="alert">{error}</div>}
   {notice&&<div className="success-box" role="status"><Check size={19}/><div>{notice}</div></div>}
   <div className="fd-panel personal-profile-card">
    <div className="photo-row"><div className="private-avatar">{photoUrl?<img src={photoUrl} alt="Your private profile photo"/>:<UserRound size={38}/>}</div><div className="photo-copy"><h2>Your photo</h2><p>Visible only in your profile. JPEG, PNG or WebP, up to 2 MB.</p><div className="profile-actions"><button disabled={busy} className="secondary" onClick={()=>input.current?.click()}><Camera size={17}/> {photo?"Change photo":"Upload photo"}</button>{photo&&<><button className="secondary" disabled={busy} onClick={()=>saveFile(photo,"FamilyDesk-profile-photo."+(photo.type==="image/png"?"png":photo.type==="image/webp"?"webp":"jpg"))}><Download size={16}/> Download</button><button className="danger" disabled={busy} onClick={remove}><Trash2 size={16}/> Remove</button></>}</div></div><input type="file" hidden ref={input} accept="image/jpeg,image/png,image/webp" onChange={e=>{upload(e.target.files?.[0]);e.target.value=""}}/></div>
    <form className="profile-form" onSubmit={save}><label className="field-label" htmlFor="private-name">Display name</label><input id="private-name" className="fd-input" value={name} required maxLength={80} onChange={e=>setName(e.target.value)}/><p className="small-note">Your display name is visible to family members on shared updates. Previously sent updates keep their original sender names.</p><label className="field-label" htmlFor="private-email">Sign-in email</label><input id="private-email" className="fd-input" value={email} readOnly/><p className="small-note">Your verified email is read-only here.</p><button className="primary" disabled={busy||!name.trim()} type="submit"><Check size={17}/> Save profile</button></form>
   </div>
   <div className="fd-panel profile-backup"><div><h2>Your data</h2><p>Download your profile and the messages you have permission to read. Attachments must be downloaded separately.</p></div><button className="secondary" disabled={busy} onClick={exportData}><Download size={18}/> Export JSON backup</button></div>
  </>}
 </section>
}
