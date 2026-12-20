import {createClient} from "@supabase/supabase-js";
const url=import.meta.env.VITE_SUPABASE_URL;
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if(!url||!key)throw new Error("FamilyDesk configuration is missing. Copy .env.example to .env.");
export const supabase=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}});
export function rootUrl(){return new URL("./",window.location.href).href}
export const bucket="familydesk-attachments";
