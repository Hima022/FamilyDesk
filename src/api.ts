import {supabase,bucket} from "./supabase";
import {classify,safeLink,titleFrom,Item} from "./inbox";
export type Family={id:string;name:string;created_at:string;role:"owner"|"sender";displayName:string};
export type Member={family_id:string;user_id:string;role:"owner"|"sender";display_name:string;joined_at:string};
export type Invite={id:string;email:string;created_at:string;expires_at:string;used_at:string|null;revoked_at:string|null};
export type Message=Item&{familyId:string;senderId:string;filePath:string|null};
export function getMessage(row:any):Message{return {id:row.id,familyId:row.family_id,senderId:row.sender_id,sender:row.sender_name,title:row.title,body:row.body,category:row.category,link:row.link,fileName:row.file_name,fileSize:row.file_size,filePath:row.file_path,createdAt:row.created_at,viewedAt:row.viewed_at}}
function ensure<T>(response:{data:T;error:{message:string}|null}){if(response.error)throw new Error(response.error.message);return response.data}
export async function loadFamilies(uid:string):Promise<Family[]>{
 const [spaces,mem]=await Promise.all([supabase.from("family_workspaces").select("id,name,created_at").order("created_at"),supabase.from("family_members").select("family_id,role,display_name").eq("user_id",uid)]);
 const groups=ensure(spaces)||[],members=ensure(mem)||[];
 return groups.flatMap(f=>{const m=members.find(m=>m.family_id===f.id);return m?[{...f,role:m.role as Family["role"],displayName:m.display_name}]:[]});
}
export async function createFamily(name:string,displayName:string){return ensure(await supabase.rpc("create_family",{p_name:name,p_display_name:displayName})) as string}
export async function joinFamily(token:string,displayName:string){return ensure(await supabase.rpc("join_family",{p_token:token,p_display_name:displayName})) as string}
export async function listMembers(familyId:string){return (ensure(await supabase.from("family_members").select("*").eq("family_id",familyId).order("joined_at"))||[]) as Member[]}
export async function listInvites(familyId:string){return (ensure(await supabase.rpc("list_family_invites",{p_family_id:familyId}))||[]) as Invite[]}
export async function inviteSender(familyId:string,email:string){return ensure(await supabase.rpc("invite_sender",{p_family_id:familyId,p_email:email})) as string}
export async function revokeInvite(id:string){ensure(await supabase.rpc("revoke_family_invite",{p_invite_id:id}))}
export async function removeSender(familyId:string,userId:string){ensure(await supabase.rpc("remove_family_sender",{p_family_id:familyId,p_user_id:userId}))}
export async function loadMessages(familyId:string,offset=0,limit=100):Promise<Message[]>{
 const data=ensure(await supabase.from("family_messages").select("*").eq("family_id",familyId).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+limit-1));
 return (data||[]).map(getMessage);
}
export async function updateMessage(id:string,values:{viewed_at?:string|null;category?:string}){
 const data=ensure(await supabase.from("family_messages").update(values).eq("id",id).select("id"));if(!data?.length)throw new Error("This update is unavailable or you cannot modify it.");
}
export async function markAllViewed(familyId:string){ensure(await supabase.from("family_messages").update({viewed_at:new Date().toISOString()}).eq("family_id",familyId).is("viewed_at",null))}
export async function deleteMessage(message:Message){
 const data=ensure(await supabase.from("family_messages").delete().eq("id",message.id).select("id"));if(!data?.length)throw new Error("You do not have permission to delete this message.");
 if(message.filePath){const r=await supabase.storage.from(bucket).remove([message.filePath]);if(r.error)throw new Error("Message removed, but attachment cleanup failed.")}
}
export async function openAttachment(message:Message){if(!message.filePath)return;const blob=ensure(await supabase.storage.from(bucket).download(message.filePath));if(!blob)throw new Error("Attachment unavailable.");const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=message.fileName||"attachment";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}
export async function sendMessage(input:{familyId:string;userId:string;title:string;body:string;link:string;category:string;file:File|null}){
 const {familyId,userId,file}=input,body=input.body.trim().slice(0,16000),rawTitle=input.title.trim().slice(0,180);
 const link=input.link.trim()?safeLink(input.link.trim()):safeLink(body.match(/https?:\/\/[^\s<>"']+/i)?.[0]||"");
 if(input.link.trim()&&!link)throw new Error("Enter a valid HTTP or HTTPS link.");
 if(!body&&!rawTitle&&!link&&!file)throw new Error("Add a message, link or file.");
 if(file&&(file.size<1||file.size>10*1024*1024))throw new Error("Each file must be between 1 byte and 10 MB.");
 const id=crypto.randomUUID();let path:string|null=null;
 try{
  if(file){
   path=familyId+"/"+userId+"/"+id+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100);
   ensure(await supabase.storage.from(bucket).upload(path,file,{upsert:false,contentType:"application/octet-stream"}));
  }
  const category=input.category==="auto"?classify(rawTitle+" "+body+" "+(link||"")+" "+(file?.name||"")):input.category;
  const title=rawTitle||titleFrom(body,link,file?.name||null);
  const row=ensure(await supabase.from("family_messages").insert({id,family_id:familyId,sender_id:userId,title,body,category,link,file_path:path,file_name:file?.name.slice(0,200)||null,file_size:file?.size||null}).select("*").single());
  return getMessage(row);
 }catch(e){
  if(path)await supabase.storage.from(bucket).remove([path]);
  throw e;
 }
}
