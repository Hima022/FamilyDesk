-- Private, self-service FamilyDesk profile. No user can read or edit another user's profile.
begin;
create table public.family_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
 updated_at timestamptz not null default now()
);
alter table public.family_profiles enable row level security;
revoke all on public.family_profiles from public, anon, authenticated;
grant select, insert(user_id,display_name), update(display_name,updated_at) on public.family_profiles to authenticated;
create policy family_profiles_read_self on public.family_profiles for select to authenticated using (user_id=(select auth.uid()));
create policy family_profiles_insert_self on public.family_profiles for insert to authenticated with check (user_id=(select auth.uid()));
create policy family_profiles_update_self on public.family_profiles for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

-- Self-service changes are restricted to the sender display name, not role or workspace.
grant update(display_name) on public.family_members to authenticated;
create policy family_members_update_own_name on public.family_members for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create function public.save_my_profile(p_display_name text) returns void language plpgsql security invoker set search_path='' as $$
declare uid uuid:=auth.uid(); cleaned text:=btrim(coalesce(p_display_name,''));
begin
 if uid is null then raise exception 'Sign in first.' using errcode='28000'; end if;
 if char_length(cleaned) not between 1 and 80 then raise exception 'Enter a name of 1–80 characters.'; end if;
 insert into public.family_profiles(user_id,display_name) values(uid,cleaned)
 on conflict(user_id) do update set display_name=excluded.display_name,updated_at=now();
 update public.family_members set display_name=cleaned where user_id=uid;
end;
$$;
revoke execute on function public.save_my_profile(text) from public,anon;
grant execute on function public.save_my_profile(text) to authenticated;

-- One private picture per account, never shared with other family members.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('familydesk-profile-photos','familydesk-profile-photos',false,2097152,array['image/jpeg','image/png','image/webp']);
create policy familydesk_profile_photo_read on storage.objects for select to authenticated
using (bucket_id='familydesk-profile-photos' and name=(select auth.uid())::text||'/avatar');
create policy familydesk_profile_photo_insert on storage.objects for insert to authenticated
with check (bucket_id='familydesk-profile-photos' and name=(select auth.uid())::text||'/avatar');
create policy familydesk_profile_photo_update on storage.objects for update to authenticated
using (bucket_id='familydesk-profile-photos' and name=(select auth.uid())::text||'/avatar')
with check (bucket_id='familydesk-profile-photos' and name=(select auth.uid())::text||'/avatar');
create policy familydesk_profile_photo_delete on storage.objects for delete to authenticated
using (bucket_id='familydesk-profile-photos' and name=(select auth.uid())::text||'/avatar');
commit;
