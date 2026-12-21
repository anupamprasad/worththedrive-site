-- Worth The Drive? — contact form storage.
-- Nobody can read or write this table through the public API: RLS is on and there are no policies.
-- Only the `contact` Edge Function (service role) inserts rows. Read them in the Supabase dashboard.

create extension if not exists pgcrypto;

create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 2 and 60),
  mobile      text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  email       text not null check (char_length(email) <= 254 and email ~* '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'),
  comments    text not null check (char_length(comments) between 10 and 1000),
  topic       text not null default 'other' check (topic in ('feedback', 'suggest', 'collab', 'other')),
  page        text,
  ip_hash     text,
  user_agent  text check (char_length(user_agent) <= 400),
  status      text not null default 'new' check (status in ('new', 'read', 'replied', 'spam')),
  sms_status  text,
  sms_error   text
);

comment on table public.contact_messages is 'Messages from the worththedrive.in contact form';

create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_ip_idx on public.contact_messages (ip_hash, created_at desc);
create index if not exists contact_messages_email_idx on public.contact_messages (email, created_at desc);

alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
