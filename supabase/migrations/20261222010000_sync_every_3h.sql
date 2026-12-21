-- Reliable 3-hour clock for the website sync.
-- GitHub's own `schedule:` trigger is best-effort (it can skip runs, especially on new repos), so
-- Supabase Cron also starts the "Sync & deploy" workflow every 3 hours through GitHub's API.
-- That run refreshes YouTube stats, redeploys the site and posts newly public reels to Instagram.
--
-- Needs a GitHub fine-grained token (only repo anupamprasad/worththedrive-site, permission
-- "Actions: Read and write") stored in Supabase Vault under the name 'gh_dispatch_token'.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.wtd_trigger_site_sync()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  tok text;
begin
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'gh_dispatch_token';
  if tok is null then
    raise warning 'gh_dispatch_token missing from Vault; site sync not triggered';
    return null;
  end if;
  return net.http_post(
    url := 'https://api.github.com/repos/anupamprasad/worththedrive-site/actions/workflows/site.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || tok,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'wtd-supabase-cron'
    ),
    body := '{"ref":"main"}'::jsonb
  );
end;
$$;

revoke all on function public.wtd_trigger_site_sync() from public, anon, authenticated;

-- every 3 hours at minute 5 (00:05, 03:05, ... UTC)
select cron.unschedule('wtd-site-sync') where exists (select 1 from cron.job where jobname = 'wtd-site-sync');
select cron.schedule('wtd-site-sync', '5 */3 * * *', $$select public.wtd_trigger_site_sync()$$);
