-- FamilyDesk: private workspaces, invitations, single-attachment messages and RLS.
begin;
create schema if not exists familydesk_private;
revoke all on schema familydesk_private from public, anon;
grant usage on schema familydesk_private to authenticated;

create table public.family_workspaces (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(btrim(name)) between 1 and 80),
 owner_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create index family_workspaces_owner_idx on public.family_workspaces(owner_id);

create table public.family_members (
 family_id uuid not null references public.family_workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check (role in ('owner','sender')),
 display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
 joined_at timestamptz not null default now(),
 primary key(family_id,user_id)
);
create index family_members_user_idx on public.family_members(user_id,family_id);
create unique index family_members_single_owner on public.family_members(family_id) where role='owner';

create table public.family_messages (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.family_workspaces(id) on delete cascade,
 sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 sender_name text not null default '',
 title text not null check(char_length(btrim(title)) between 1 and 180),
 body text not null default '' check(char_length(body)<=16000),
 category text not null check(category in ('gov','private','exams','faith','health','other')),
 link text check(link is null or (char_length(link)<=4000 and link ~* '^https?://[^[:space:]]+$')),
 file_path text, file_name text, file_size integer,
 created_at timestamptz not null default now(),
 viewed_at timestamptz,
 check ((file_path is null and file_name is null and file_size is null) or
  (file_path is not null and file_name is not null and char_length(file_name) between 1 and 200
   and file_size is not null and file_size between 1 and 10485760 and
   file_path like family_id::text||'/'||sender_id::text||'/'||id::text||'/%'))
);
create index family_messages_inbox_idx on public.family_messages(family_id,created_at desc);
create index family_messages_sender_idx on public.family_messages(sender_id,family_id,created_at desc);
create index family_messages_unviewed_idx on public.family_messages(family_id,created_at desc) where viewed_at is null;
create unique index family_messages_file_idx on public.family_messages(file_path) where file_path is not null;

create table familydesk_private.invites (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.family_workspaces(id) on delete cascade,
 email text not null check(char_length(email)<=320),
 token_hash bytea not null unique,
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '7 days'),
 used_at timestamptz,
 revoked_at timestamptz
);
create index family_invites_family_idx on familydesk_private.invites(family_id,created_at desc);
create index family_invites_created_by_idx on familydesk_private.invites(created_by,created_at desc);
alter table familydesk_private.invites enable row level security;
revoke all on familydesk_private.invites from public, anon, authenticated;

-- These narrowly scoped helpers live outside the exposed schema.
create function familydesk_private.family_role(p_family_id uuid) returns text
language sql stable security definer set search_path=''
as $$select m.role from public.family_members m where m.family_id=p_family_id and m.user_id=(select auth.uid())$$;

create function familydesk_private.verified_user() returns uuid
language plpgsql stable security definer set search_path=''
as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from auth.users a where a.id=u and a.email is not null and a.email_confirmed_at is not null) then
   raise exception 'Please sign in with a verified email account.' using errcode='28000';
 end if;
 return u;
end;
$$;

create function familydesk_private.create_family(p_name text,p_display_name text) returns uuid
language plpgsql security definer set search_path=''
as $$
declare u uuid:=familydesk_private.verified_user(); f uuid;
begin
 if char_length(btrim(coalesce(p_name,''))) not between 1 and 80 or char_length(btrim(coalesce(p_display_name,''))) not between 1 and 80 then raise exception 'Enter a workspace and display name.'; end if;
 if (select count(*) from public.family_workspaces w where w.owner_id=u)>=10 then raise exception 'Maximum of ten workspaces reached.'; end if;
 insert into public.family_workspaces(name,owner_id) values(btrim(p_name),u) returning id into f;
 insert into public.family_members(family_id,user_id,role,display_name) values(f,u,'owner',btrim(p_display_name));
 return f;
end;
$$;

create function familydesk_private.invite_sender(p_family_id uuid,p_email text) returns text
language plpgsql security definer set search_path=''
as $$
declare u uuid:=familydesk_private.verified_user(); normalized text:=lower(btrim(coalesce(p_email,''))); token text;
begin
 if familydesk_private.family_role(p_family_id) is distinct from 'owner' then raise exception 'Only the workspace owner can invite members.' using errcode='42501'; end if;
 if char_length(normalized)>320 or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address.'; end if;
 if (select count(*) from familydesk_private.invites i where i.created_by=u and i.created_at>now()-interval '1 day')>=30 then raise exception 'Daily invitation limit reached.'; end if;
 token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into familydesk_private.invites(family_id,email,token_hash,created_by) values(p_family_id,normalized,sha256(convert_to(token,'UTF8')),u);
 return token;
end;
$$;

create function familydesk_private.join_family(p_token text,p_display_name text) returns uuid
language plpgsql security definer set search_path=''
as $$
declare u uuid:=familydesk_private.verified_user(); invitation familydesk_private.invites%rowtype; member_email text;
begin
 if char_length(btrim(coalesce(p_display_name,''))) not between 1 and 80 then raise exception 'Enter your display name.'; end if;
 if coalesce(p_token,'') !~ '^[a-f0-9]{64}$' then raise exception 'Invalid or expired invite.'; end if;
 select * into invitation from familydesk_private.invites i where i.token_hash=sha256(convert_to(p_token,'UTF8')) for update;
 if not found or invitation.used_at is not null or invitation.revoked_at is not null or invitation.expires_at<=now() then raise exception 'Invalid or expired invite.'; end if;
 select lower(a.email) into member_email from auth.users a where a.id=u;
 if member_email is distinct from invitation.email then raise exception 'Sign in with the email address this invitation was created for.'; end if;
 insert into public.family_members(family_id,user_id,role,display_name) values(invitation.family_id,u,'sender',btrim(p_display_name)) on conflict (family_id,user_id) do nothing;
 update familydesk_private.invites set used_at=now() where id=invitation.id;
 return invitation.family_id;
end;
$$;

create function familydesk_private.list_invites(p_family_id uuid)
returns table(id uuid,email text,created_at timestamptz,expires_at timestamptz,used_at timestamptz,revoked_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
begin
 if familydesk_private.family_role(p_family_id) is distinct from 'owner' then raise exception 'Only the workspace owner can view invitations.' using errcode='42501'; end if;
 return query select i.id,i.email,i.created_at,i.expires_at,i.used_at,i.revoked_at from familydesk_private.invites i where i.family_id=p_family_id order by i.created_at desc limit 100;
end;
$$;

create function familydesk_private.revoke_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path=''
as $$
begin
 update familydesk_private.invites i set revoked_at=now() where i.id=p_invite_id and i.used_at is null and i.revoked_at is null and familydesk_private.family_role(i.family_id)='owner';
 if not found then raise exception 'Invitation is unavailable or you do not have permission.'; end if;
end;
$$;

create function familydesk_private.remove_sender(p_family_id uuid,p_user_id uuid) returns void
language plpgsql security definer set search_path=''
as $$
begin
 if familydesk_private.family_role(p_family_id) is distinct from 'owner' then raise exception 'Only the workspace owner can manage members.' using errcode='42501'; end if;
 delete from public.family_members where family_id=p_family_id and user_id=p_user_id and role='sender';
end;
$$;

create function familydesk_private.set_sender_name() returns trigger
language plpgsql security invoker set search_path=''
as $$
begin
 select m.display_name into new.sender_name from public.family_members m where m.family_id=new.family_id and m.user_id=new.sender_id;
 if new.sender_name is null then raise exception 'You are not a member of this family.' using errcode='42501'; end if;
 return new;
end;
$$;
create trigger family_messages_sender_name before insert on public.family_messages
for each row execute function familydesk_private.set_sender_name();

-- RPC wrappers are security INVOKER. Internal helper functions independently authenticate/authorize.
create function public.create_family(p_name text,p_display_name text) returns uuid
language sql security invoker set search_path='' as $$select familydesk_private.create_family(p_name,p_display_name)$$;
create function public.invite_sender(p_family_id uuid,p_email text) returns text
language sql security invoker set search_path='' as $$select familydesk_private.invite_sender(p_family_id,p_email)$$;
create function public.join_family(p_token text,p_display_name text) returns uuid
language sql security invoker set search_path='' as $$select familydesk_private.join_family(p_token,p_display_name)$$;
create function public.list_family_invites(p_family_id uuid)
returns table(id uuid,email text,created_at timestamptz,expires_at timestamptz,used_at timestamptz,revoked_at timestamptz)
language sql stable security invoker set search_path='' as $$select * from familydesk_private.list_invites(p_family_id)$$;
create function public.revoke_family_invite(p_invite_id uuid) returns void
language sql security invoker set search_path='' as $$select familydesk_private.revoke_invite(p_invite_id)$$;
create function public.remove_family_sender(p_family_id uuid,p_user_id uuid) returns void
language sql security invoker set search_path='' as $$select familydesk_private.remove_sender(p_family_id,p_user_id)$$;

alter table public.family_workspaces enable row level security;
alter table public.family_members enable row level security;
alter table public.family_messages enable row level security;
revoke all on public.family_workspaces,public.family_members,public.family_messages from anon,authenticated;
grant select on public.family_workspaces,public.family_members,public.family_messages to authenticated;
grant insert(id,family_id,sender_id,title,body,category,link,file_path,file_name,file_size) on public.family_messages to authenticated;
grant update(category,viewed_at) on public.family_messages to authenticated;
grant delete on public.family_messages to authenticated;

create policy workspace_read on public.family_workspaces for select to authenticated
using (familydesk_private.family_role(id) is not null);
create policy members_read on public.family_members for select to authenticated
using (user_id=(select auth.uid()) or familydesk_private.family_role(family_id)='owner');
create policy messages_read on public.family_messages for select to authenticated
using (familydesk_private.family_role(family_id)='owner' or (sender_id=(select auth.uid()) and familydesk_private.family_role(family_id)='sender'));
create policy messages_insert on public.family_messages for insert to authenticated
with check (sender_id=(select auth.uid()) and familydesk_private.family_role(family_id) in ('owner','sender') and viewed_at is null);
create policy messages_update on public.family_messages for update to authenticated
using (familydesk_private.family_role(family_id)='owner') with check (familydesk_private.family_role(family_id)='owner');
create policy messages_delete on public.family_messages for delete to authenticated
using (familydesk_private.family_role(family_id)='owner');

-- Private storage: the first two path components are the workspace and sender IDs.
insert into storage.buckets(id,name,public,file_size_limit) values('familydesk-attachments','familydesk-attachments',false,10485760);
create function familydesk_private.attachment_allowed(p_path text,p_action text) returns boolean
language plpgsql stable security definer set search_path=''
as $$
declare f uuid; s uuid; r text; u uuid:=auth.uid();
begin
 if u is null or split_part(p_path,'/',1)!~'^[0-9a-f-]{36}$' or split_part(p_path,'/',2)!~'^[0-9a-f-]{36}$' then return false; end if;
 begin f:=split_part(p_path,'/',1)::uuid; s:=split_part(p_path,'/',2)::uuid; exception when invalid_text_representation then return false; end;
 r:=familydesk_private.family_role(f);
 if p_action='insert' then return coalesce(r in ('owner','sender') and s=u,false); end if;
 if p_action='read' then return coalesce(r='owner' or (r='sender' and s=u),false); end if;
 if p_action='delete' then return coalesce(r='owner' or (r='sender' and s=u and not exists(select 1 from public.family_messages m where m.file_path=p_path)),false); end if;
 return false;
end;
$$;

create policy familydesk_attachment_read on storage.objects for select to authenticated
using (bucket_id='familydesk-attachments' and familydesk_private.attachment_allowed(name,'read'));
create policy familydesk_attachment_insert on storage.objects for insert to authenticated
with check (bucket_id='familydesk-attachments' and familydesk_private.attachment_allowed(name,'insert'));
create policy familydesk_attachment_delete on storage.objects for delete to authenticated
using (bucket_id='familydesk-attachments' and familydesk_private.attachment_allowed(name,'delete'));

revoke execute on all functions in schema familydesk_private from public,anon,authenticated;
grant execute on function familydesk_private.family_role(uuid), familydesk_private.create_family(text,text),
 familydesk_private.invite_sender(uuid,text),familydesk_private.join_family(text,text),familydesk_private.list_invites(uuid),
 familydesk_private.revoke_invite(uuid),familydesk_private.remove_sender(uuid,uuid),familydesk_private.attachment_allowed(text,text) to authenticated;
revoke execute on function public.create_family(text,text),public.invite_sender(uuid,text),public.join_family(text,text),
 public.list_family_invites(uuid),public.revoke_family_invite(uuid),public.remove_family_sender(uuid,uuid) from public,anon,authenticated;
grant execute on function public.create_family(text,text),public.invite_sender(uuid,text),public.join_family(text,text),
 public.list_family_invites(uuid),public.revoke_family_invite(uuid),public.remove_family_sender(uuid,uuid) to authenticated;
commit;
