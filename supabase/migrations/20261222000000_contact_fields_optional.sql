-- Every contact-form field is optional. Values that are present still have to pass the checks
-- (a CHECK passes on NULL), and a row must carry at least one of them.
alter table public.contact_messages
  alter column name drop not null,
  alter column mobile drop not null,
  alter column email drop not null,
  alter column comments drop not null;

alter table public.contact_messages drop constraint if exists contact_messages_not_blank;
alter table public.contact_messages
  add constraint contact_messages_not_blank
  check (coalesce(name, mobile, email, comments) is not null);
