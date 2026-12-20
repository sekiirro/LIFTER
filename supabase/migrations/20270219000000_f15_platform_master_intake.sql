-- F15 Platform Master Intake Architecture (Phase 5)
-- PO manages the global Master Intake template (versioned, immutable once published).
-- Every newly created workspace automatically receives its own independent, published
-- copy of the latest approved Master Intake. Workspace customization never modifies
-- the master or other workspaces; publishing a new master never overwrites existing
-- customized workspace forms.
-- Legacy workspaces are NOT mass-updated. Only the two new acceptance workspaces
-- receive a new published v3 carrying the restored 37-question master (preserving v1/v2).

create table if not exists app_private.platform_master_intake_templates (
  version_number integer primary key check (version_number >= 1),
  id uuid not null default gen_random_uuid() unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  definition jsonb not null,
  status text not null check (status in ('draft', 'published')),
  terms_policy_version text not null,
  created_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default transaction_timestamp(),
  published_at timestamptz,
  updated_at timestamptz not null default transaction_timestamp(),
  constraint platform_master_intake_pub_ts check ((status = 'published') = (published_at is not null))
);

alter table app_private.platform_master_intake_templates enable row level security;
alter table app_private.platform_master_intake_templates force row level security;
revoke all on app_private.platform_master_intake_templates from public, anon, authenticated, service_role;

create table if not exists app_private.platform_master_intake_requests (
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid not null,
  operation text not null check (operation in ('save_draft', 'publish')),
  payload_hash text not null,
  result jsonb not null,
  created_at timestamptz not null default transaction_timestamp(),
  primary key (actor_user_id, request_id)
);

alter table app_private.platform_master_intake_requests enable row level security;
alter table app_private.platform_master_intake_requests force row level security;
revoke all on app_private.platform_master_intake_requests from public, anon, authenticated, service_role;

create or replace function app_private.f15_latest_published_terms_version()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select tp.version
  from app_private.terms_policy_versions tp
  where tp.policy_kind = 'terms'
    and tp.status = 'published'
  order by tp.created_at desc, tp.version desc
  limit 1;
$$;

alter function app_private.f15_latest_published_terms_version() owner to postgres;
revoke all on function app_private.f15_latest_published_terms_version() from public, anon, authenticated, service_role;

create or replace function app_private.guard_platform_master_intake_template()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'published' then
      raise exception 'published master intake versions are immutable' using errcode = '23514';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.status = 'published' then
    raise exception 'published master intake versions are immutable' using errcode = '23514';
  end if;

  if not app_private.f15_valid_builder_definition(new.definition, true)
    or not app_private.f15_builder_dependencies_valid(new.definition) then
    raise exception 'invalid master intake definition' using errcode = '23514';
  end if;

  if new.status = 'published' then
    if new.published_at is null then
      new.published_at := clock_timestamp();
    end if;
    if not app_private.f15_current_terms_policy(new.terms_policy_version) then
      raise exception 'current published terms policy required' using errcode = '23514';
    end if;
  elsif new.published_at is not null then
    raise exception 'draft master intake cannot have published_at' using errcode = '23514';
  end if;

  new.updated_at := clock_timestamp();
  return new;
end;
$$;

alter function app_private.guard_platform_master_intake_template() owner to postgres;
revoke all on function app_private.guard_platform_master_intake_template() from public, anon, authenticated, service_role;

drop trigger if exists platform_master_intake_templates_guard on app_private.platform_master_intake_templates;
create trigger platform_master_intake_templates_guard
  before insert or update or delete on app_private.platform_master_intake_templates
  for each row execute function app_private.guard_platform_master_intake_template();

-- Seed version 1 (published) with the restored 37-question "Your First Step" master.
do $$
declare
  current_terms text := app_private.f15_latest_published_terms_version();
  master_def jsonb := pg_catalog.convert_from(
    pg_catalog.decode('eyJ0aXRsZSI6eyJlbiI6IllvdXIgRmlyc3QgU3RlcCIsImFyIjoi2K7Yt9mI2KrZgyDYp9mE2KPZiNmE2YkifSwic2VjdGlvbnMiOlt7ImlkIjoiYmFzaWMiLCJ0aXRsZSI6eyJlbiI6IkJhc2ljIEluZm9ybWF0aW9uIiwiYXIiOiLYp9mE2KjZitin2YbYp9iqINin2YTYo9iz2KfYs9mK2KkifX0seyJpZCI6InRyYWluaW5nIiwidGl0bGUiOnsiZW4iOiJUcmFpbmluZyIsImFyIjoi2KfZhNiq2YXYsdmK2YYifX0seyJpZCI6Im51dHJpdGlvbiIsInRpdGxlIjp7ImVuIjoiTnV0cml0aW9uIiwiYXIiOiLYp9mE2KrYutiw2YrYqSJ9fV0sInF1ZXN0aW9ucyI6W3siaWQiOiJCMDEiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJwcm9maWxlVGV4dCIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJGdWxsIG5hbWUgKHRocmVlIHBhcnRzKSIsImFyIjoi2KfZhNin2LPZhSDYp9mE2KvZhNin2KvZiiJ9LCJwcm9maWxlRmllbGQiOiJmdWxsTmFtZSJ9LHsiaWQiOiJCMDIiLCJzZWN0aW9uSWQiOiJiYXNpYyIsInR5cGUiOiJjb21wdXRlZEFnZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJBZ2UiLCJhciI6Itin2YTYudmF2LEifSwiZGF0ZU9mQmlydGhGaWVsZCI6ImRhdGVPZkJpcnRoIn0seyJpZCI6IkIwMyIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IGhhdmUgYW55IGNocm9uaWMgY29uZGl0aW9ucz8iLCJhciI6Iti52YbYr9mDINij2Yog2KPZhdix2KfYtiDZhdiy2YXZhtip2J8ifX0seyJpZCI6IkIwMy5kZXRhaWxzIiwic2VjdGlvbklkIjoiYmFzaWMiLCJ0eXBlIjoibG9uZ1RleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTAwMCwibGFiZWwiOnsiZW4iOiJQbGVhc2UgZGVzY3JpYmUgeW91ciBjaHJvbmljIGNvbmRpdGlvbnMuIiwiYXIiOiLYp9mD2KrYqCDYqtmB2KfYtdmK2YQg2KfZhNij2YXYsdin2LYg2KfZhNmF2LLZhdmG2Kkg2KfZhNmE2Yog2LnZhtiv2YMifSwicHJpdmFjeSI6ImhlYWx0aCIsIndoZW4iOnsibW9kZSI6ImFsbCIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJCMDMiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjp0cnVlfV19fSx7ImlkIjoiQjA0Iiwic2VjdGlvbklkIjoiYmFzaWMiLCJ0eXBlIjoibnVtYmVyIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXQgaXMgeW91ciBjdXJyZW50IHdlaWdodD8iLCJhciI6ItmI2LLZhtmDINin2YTYrdin2YTZiiDZg9in2YXYnyJ9LCJ1bml0Ijp7ImVuIjoia2ciLCJhciI6ImtnIn0sInZhbGlkYXRpb24iOnsibWluIjoxLCJtYXgiOjMwMCwic3RlcCI6MC4xfX0seyJpZCI6IkIwNSIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiV2hhdCBpcyB5b3VyIG9jY3VwYXRpb24/IiwiYXIiOiLYpdmK2Ycg2YjYuNmK2YHYqtmD2J8ifX0seyJpZCI6IkIwNiIsInNlY3Rpb25JZCI6ImJhc2ljIiwidHlwZSI6InNpbmdsZUNob2ljZSIsInJlcXVpcmVkIjp0cnVlLCJsYWJlbCI6eyJlbiI6IkdlbmRlciIsImFyIjoi2KfZhNmG2YjYuSJ9LCJwcml2YWN5IjoicGVyc29uYWwiLCJjaG9pY2VzIjpbIm1hbGUiLCJmZW1hbGUiXSwib3B0aW9uTGFiZWxzIjpbeyJlbiI6Ik1hbGUiLCJhciI6Itiw2YPYsSJ9LHsiZW4iOiJGZW1hbGUiLCJhciI6Itij2YbYq9mJIn1dLCJwdXJwb3NlIjoibjEyLXNlcmllcyJ9LHsiaWQiOiJUMDEiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IldoYXQgaXMgeW91ciBuZWFyLXRlcm0gZ29hbD8iLCJhciI6Itil2YrZhyDZh9iv2YHZgyDYudmE2Ykg2KfZhNmF2LPYqtmI2Ykg2KfZhNmC2LHZitio2J8ifX0seyJpZCI6IlQwMiIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IGhhdmUgYW55IGluanVyaWVzPyIsImFyIjoi2LnZhtiv2YMg2KPZiiDYpdi12KfYqNip2J8ifX0seyJpZCI6IlQwMi5kZXRhaWxzIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoibG9uZ1RleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTAwMCwibGFiZWwiOnsiZW4iOiJUZWxsIHVzIGFib3V0IHRoZSBpbmp1cnkuIiwiYXIiOiLYp9it2YPZitmE2YbYpyDYqtmB2KfYtdmK2YQg2KfZhNil2LXYp9io2KkifSwicHJpdmFjeSI6ImhlYWx0aCIsIndoZW4iOnsibW9kZSI6ImFsbCIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJUMDIiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjp0cnVlfV19fSx7ImlkIjoiVDAzIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkhvdyBtYW55IGRheXMgYSB3ZWVrIHdvdWxkIHlvdSBsaWtlIHRvIHRyYWluPyIsImFyIjoi2K3Yp9io2Kgg2KrYqtmF2LHZhiDZg9in2YUg2YrZiNmFINmB2Yog2KfZhNij2LPYqNmI2LnYnyJ9LCJjaG9pY2VzIjpbIjIiLCIzIiwiNCIsIjUiLCI2Il0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiIyIGRheXMiLCJhciI6IjIifSx7ImVuIjoiMyBkYXlzIiwiYXIiOiIzIn0seyJlbiI6IjQgZGF5cyIsImFyIjoiNCJ9LHsiZW4iOiI1IGRheXMiLCJhciI6IjUifSx7ImVuIjoiNiBkYXlzIiwiYXIiOiI2In1dfSx7ImlkIjoiVDA0Iiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkhvdyBtdWNoIHRpbWUgY2FuIHlvdSBzZXQgYXNpZGUgZm9yIGEgd29ya291dD8iLCJhciI6Itiq2YLYr9ixINiq2K7Ytdi1INmI2YLYqiDZgtivINil2YrZhyDZhNmE2KrZhdix2YrZhtip2J8ifSwiY2hvaWNlcyI6WyJsZXNzX3RoYW5fOTAiLCJhdF9sZWFzdF85MCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiTGVzcyB0aGFuIGFuIGhvdXIgYW5kIGEgaGFsZiIsImFyIjoi2KPZgtmEINmF2YYg2LPYp9i52Kkg2YjZhti1In0seyJlbiI6IkFuIGhvdXIgYW5kIGEgaGFsZiBvciBtb3JlIiwiYXIiOiLYs9in2LnYqSDZiNmG2LUg2KPZiCDYo9mD2KrYsSJ9XX0seyJpZCI6IlQwNSIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiRG8geW91IHBsYXkgYSBzcG9ydCBpbiBhZGRpdGlvbiB0byBnb2luZyB0byB0aGUgZ3ltPyIsImFyIjoi2KjYqtmE2LnYqCDYo9mKINix2YrYp9i22Kkg2KjYrNin2YbYqCDYp9mE2KzZitmF2J8ifX0seyJpZCI6IlQwNS5zcG9ydCIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiV2hpY2ggc3BvcnQgZG8geW91IHBsYXk/IiwiYXIiOiLYpdmK2Ycg2KfZhNix2YrYp9i22Kkg2KfZhNmE2Yog2KjYqtmE2LnYqNmH2KfYnyJ9LCJ3aGVuIjp7Im1vZGUiOiJhbGwiLCJjb25kaXRpb25zIjpbeyJxdWVzdGlvbklkIjoiVDA1Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6dHJ1ZX1dfX0seyJpZCI6IlQwNiIsInNlY3Rpb25JZCI6InRyYWluaW5nIiwidHlwZSI6ImxvbmdUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldoYXQgZG8geW91IGNvbnNpZGVyIHlvdXIgd2VhayBwb2ludHM/IiwiYXIiOiLYtNin2YrZgSDYpdmK2Ycg2YbZgtin2Lcg2LbYudmB2YPYnyJ9fSx7ImlkIjoiVDA3Lmxpa2VkIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJFeGVyY2lzZXMgeW91IGxpa2UiLCJhciI6Itin2YTYqtmF2KfYsdmK2YYg2KfZhNmE2Yog2KjYqtit2KjZh9inIn19LHsiaWQiOiJUMDcuZGlzbGlrZWQiLCJzZWN0aW9uSWQiOiJ0cmFpbmluZyIsInR5cGUiOiJzaG9ydFRleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTUwLCJsYWJlbCI6eyJlbiI6IkV4ZXJjaXNlcyB5b3UgZGlzbGlrZSIsImFyIjoi2KfZhNiq2YXYp9ix2YrZhiDYp9mE2YTZiiDYqNiq2YPYsdmH2YfYpyJ9fSx7ImlkIjoiVDA4Iiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoiYm9vbGVhbiIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJUcmFpbmluZyBzcGxpdCIsImFyIjoi2LnYp9mK2LIg2YbYuNin2YUg2KrZhdix2YrZhiDZhdi52YrZhtifIn19LHsiaWQiOiJUMDguc3lzdGVtIiwic2VjdGlvbklkIjoidHJhaW5pbmciLCJ0eXBlIjoic2hvcnRUZXh0IiwicmVxdWlyZWQiOmZhbHNlLCJjaGFyTGltaXQiOjE1MCwibGFiZWwiOnsiZW4iOiJXaGF0IHRyYWluaW5nIHNwbGl0IHdvdWxkIHlvdSBsaWtlIHRvIGZvbGxvdz8iLCJhciI6Itil2YrZhyDZhti42KfZhSDYp9mE2KrZhdix2YrZhiDYp9mE2YTZiiDYrdin2KjYqCDYqtmF2LTZiiDYudmE2YrZh9ifIn0sIndoZW4iOnsibW9kZSI6ImFsbCIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJUMDgiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjp0cnVlfV19fSx7ImlkIjoiTjAxIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNpbmdsZUNob2ljZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgZ29hbCBmb3IgeW91ciBudXRyaXRpb24gcGxhbj8iLCJhciI6Itil2YrZhyDZh9iv2YHZgyDZhdmGINin2YTZhti42KfZhSDYp9mE2LrYsNin2KbZitifIn0sImNob2ljZXMiOlsiY3V0IiwiY3V0X2Zhc3QiLCJidWxrIiwiYnVsa19mYXN0IiwicmVjb21wb3NpdGlvbiJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiRmF0IGxvc3MiLCJhciI6Itiq2YbYtNmK2YEifSx7ImVuIjoiRmFzdCBmYXQgbG9zcyIsImFyIjoi2KrZhti02YrZgSDYs9ix2YrYuSJ9LHsiZW4iOiJNdXNjbGUgZ2FpbiIsImFyIjoi2KrYttiu2YrZhSJ9LHsiZW4iOiJGYXN0IG11c2NsZSBnYWluIiwiYXIiOiLYqti22K7ZitmFINiz2LHZiti5In0seyJlbiI6IkJvZHkgcmVjb21wb3NpdGlvbiIsImFyIjoi2KXYudin2K/YqSDYqti02YPZitmEINin2YTYrNiz2YUifV0sIm9wdGlvbkRlc2NyaXB0aW9ucyI6W3siZW4iOiJGYXQgbG9zcyBhdCBhIG1vZGVyYXRlIHJhdGUgd2hpbGUgcHJlc2VydmluZyBhcyBtdWNoIG11c2NsZSBtYXNzIGFzIHBvc3NpYmxlLiIsImFyIjoi2K7Ys9in2LHYqSDYr9mH2YjZhiDYqNmF2LnYr9mEINmF2KrZiNiz2Lcg2YXYuSDYp9mE2K3Zgdin2Lgg2LnZhNmJINij2YPYqNixINmC2K/YsSDZhdmF2YPZhiDZhdmGINin2YTZg9iq2YTYqSDYp9mE2LnYttmE2YrYqSJ9LHsiZW4iOiJGYXN0ZXIgZmF0IGxvc3MsIHdpdGggYSBoaWdoZXIgY2hhbmNlIG9mIG11c2NsZSBsb3NzIG9yIHJlZHVjZWQgcGVyZm9ybWFuY2UuIiwiYXIiOiLYrtiz2KfYsdipINiv2YfZiNmGINio2YXYudiv2YQg2KPYs9ix2LnYjCDZhdi5INin2K3YqtmF2KfZhNmK2Kkg2KPYudmE2Ykg2YTZgdmC2K/Yp9mGINi52LbZhNin2Kog2KPZiCDYp9mE2KrYo9ir2YrYsSDYudmE2Ykg2KfZhNij2K/Yp9ihIn0seyJlbiI6IkluY3JlYXNlIG11c2NsZSBtYXNzIHdoaWxlIGxpbWl0aW5nIGZhdCBnYWluIGFzIG11Y2ggYXMgcG9zc2libGUuIiwiYXIiOiLYstmK2KfYr9ipINin2YTZg9iq2YTYqSDYp9mE2LnYttmE2YrYqSDZhdi5INiq2YLZhNmK2YQg2KfZg9iq2LPYp9ioINin2YTYr9mH2YjZhiDZgtiv2LEg2KfZhNil2YXZg9in2YYifSx7ImVuIjoiSW5jcmVhc2UgYm9keSB3ZWlnaHQgYW5kIG11c2NsZSBtYXNzIGZhc3Rlciwgd2l0aCBhIGhpZ2hlciBjaGFuY2Ugb2YgZ2FpbmluZyBmYXQuIiwiYXIiOiLYstmK2KfYr9ipINin2YTZiNiy2YYg2YjYp9mE2YPYqtmE2Kkg2KfZhNi52LbZhNmK2Kkg2KjZhdi52K/ZhCDYo9iz2LHYudiMINmF2Lkg2KfYrdiq2YXYp9mE2YrYqSDYp9mD2KrYs9in2Kgg2K/Zh9mI2YYg2KPZg9iq2LEifSx7ImVuIjoiSW5jcmVhc2UgbXVzY2xlIG1hc3Mgd2hpbGUgcmVkdWNpbmcgYm9keS1mYXQgcGVyY2VudGFnZSBhdCB0aGUgc2FtZSB0aW1lLiIsImFyIjoi2LLZitin2K/YqSDYp9mE2YPYqtmE2Kkg2KfZhNi52LbZhNmK2Kkg2YXYuSDYqtmC2YTZitmEINmG2LPYqNipINin2YTYr9mH2YjZhiDZgdmKINmG2YHYsyDYp9mE2YjZgtiqIn1dfSx7ImlkIjoiTjAyIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6Im51bWJlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJXaGF0IGlzIHlvdXIgaGVpZ2h0IGluIGNlbnRpbWV0ZXJzPyIsImFyIjoi2LfZiNmE2YMg2YPYp9mFINio2KfZhNiz2YbYqtmK2YXYqtix2J8ifSwidW5pdCI6eyJlbiI6ImNtIiwiYXIiOiJjbSJ9LCJ2YWxpZGF0aW9uIjp7Im1pbiI6MSwibWF4IjozMDAsInN0ZXAiOjAuMX19LHsiaWQiOiJOMDMiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkhvdyBhY3RpdmUgYXJlIHlvdSBhbmQgaG93IG11Y2ggZG8geW91IG1vdmUgZHVyaW5nIHRoZSBkYXk/IiwiYXIiOiLZhdiz2KrZiNmJINmG2LTYp9i32YMg2YjYrdix2YPYqtmDINiu2YTYp9mEINin2YTZitmI2YUg2LnYp9mF2YQg2KXYstin2YrYnyJ9LCJjaG9pY2VzIjpbInNlZGVudGFyeSIsImxpZ2h0IiwibW9kZXJhdGUiLCJoaWdoIl0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiJTaXR0aW5nIGZvciBtb3N0IG9mIHRoZSBkYXkiLCJhciI6Itij2LrZhNioINin2YTZitmI2YUg2YLYp9i52K8ifSx7ImVuIjoiTGlnaHQgbW92ZW1lbnQgYW5kIHdhbGtpbmciLCJhciI6Itit2LHZg9ipINmI2YXYtNmKINiu2YHZitmBIn0seyJlbiI6Ik1vZGVyYXRlIG1vdmVtZW50IGFuZCB3YWxraW5nIiwiYXIiOiLYrdix2YPYqSDZiNmF2LTZiiDZhdiq2YjYs9i3In0seyJlbiI6IkEgbG90IG9mIG1vdmVtZW50IG9yIHBoeXNpY2FsbHkgZGVtYW5kaW5nIHdvcmsiLCJhciI6Itit2LHZg9ipINmD2KrZitixINij2Ygg2LTYutmEINio2K/ZhtmKINmF2KzZh9ivIn1dfSx7ImlkIjoiTjA0Iiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6ImJvb2xlYW4iLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiQXJlIHlvdSBhbGxlcmdpYyB0byBhbnkgZm9vZHM/IiwiYXIiOiLYudmG2K/ZgyDYrdiz2KfYs9mK2Kkg2YXZhiDYo9mD2YQg2YXYudmK2YbYnyJ9fSx7ImlkIjoiTjA0LmRldGFpbHMiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibG9uZ1RleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTAwMCwibGFiZWwiOnsiZW4iOiJMaXN0IHRoZSBmb29kcyB5b3UgYXJlIGFsbGVyZ2ljIHRvLiIsImFyIjoi2KfZg9iq2Kgg2KfZhNij2YPZhNin2Kog2KfZhNmE2Yog2LnZhtiv2YMg2K3Ys9in2LPZitipINmF2YbZh9inIn0sInByaXZhY3kiOiJoZWFsdGgiLCJ3aGVuIjp7Im1vZGUiOiJhbGwiLCJjb25kaXRpb25zIjpbeyJxdWVzdGlvbklkIjoiTjA0Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6dHJ1ZX1dfX0seyJpZCI6Ik4wNSIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJib29sZWFuIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IkFyZSB5b3UgY3VycmVudGx5IHRha2luZyBhbnkgbWVkaWNhdGlvbnMgb3Igc3VwcGxlbWVudHM/IiwiYXIiOiLYqNiq2LPYqtiu2K/ZhSDYo9iv2YjZitipINij2Ygg2YXZg9mF2YTYp9iqINit2KfZhNmK2YvYp9ifIn19LHsiaWQiOiJOMDUubWVkaWNhdGlvbnMiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibG9uZ1RleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImNoYXJMaW1pdCI6MTAwMCwibGFiZWwiOnsiZW4iOiJMaXN0IHRoZSBtZWRpY2F0aW9ucyBhbmQgc3VwcGxlbWVudHMgeW91IHRha2UuIiwiYXIiOiLYp9mD2KrYqCDYo9iz2YXYp9ihINin2YTYo9iv2YjZitipINmI2KfZhNmF2YPZhdmE2KfYqiDYp9mE2YTZiiDYqNiq2LPYqtiu2K/ZhdmH2KcifSwicHJpdmFjeSI6ImhlYWx0aCIsIndoZW4iOnsibW9kZSI6ImFsbCIsImNvbmRpdGlvbnMiOlt7InF1ZXN0aW9uSWQiOiJOMDUiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjp0cnVlfV19fSx7ImlkIjoiTjA1LnN1cHBsZW1lbnRfc3VnZ2VzdGlvbiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJib29sZWFuIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldvdWxkIHlvdSBsaWtlIHVzIHRvIHN1Z2dlc3QgZGlldGFyeSBzdXBwbGVtZW50cz8iLCJhciI6Itiq2K3YqCDZhtmC2KrYsditINi52YTZitmDINmF2YPZhdmE2KfYqiDYutiw2KfYptmK2KnYnyJ9LCJ3aGVuIjp7Im1vZGUiOiJhbGwiLCJjb25kaXRpb25zIjpbeyJxdWVzdGlvbklkIjoiTjA1Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6ZmFsc2V9XX19LHsiaWQiOiJOMDYiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoibG9uZ1RleHQiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiVGVsbCB1cyB3aGF0IGEgdHlwaWNhbCBkYXkgb2YgZWF0aW5nIGxvb2tzIGxpa2UgZm9yIHlvdS4iLCJhciI6Itin2K3Zg9mK2YTZiiDZitmI2YUg2KPZg9mE2YMg2KfZhNmF2LnYqtin2K8g2LnYqNin2LHYqSDYudmGINil2YrZh9ifIn19LHsiaWQiOiJOMDcubWVhbF9jb3VudCIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJtZWFsQ291bnQiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiSG93IG1hbnkgbWVhbHMgd291bGQgeW91IGxpa2UgdG8gZWF0IHBlciBkYXk/IiwiYXIiOiLYrdin2KjYqCDYqtin2YPZhCDZg9in2YUg2YjYrNio2Kkg2YHZiiDYp9mE2YrZiNmF2J8ifSwiY2hvaWNlcyI6WyIyIiwiMyIsIjQiLCI1Il0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiIyIG1lYWxzIiwiYXIiOiLZiNis2KjYqtmK2YYifSx7ImVuIjoiMyBtZWFscyIsImFyIjoiMyDZiNis2KjYp9iqIn0seyJlbiI6IjQgbWVhbHMiLCJhciI6IjQg2YjYrNio2KfYqiJ9LHsiZW4iOiI1IG1lYWxzIiwiYXIiOiI1INmI2KzYqNin2KoifV19LHsiaWQiOiJOMDcudHJhaW5pbmdfdGltaW5nIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6ImRlcml2ZWRDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiQWZ0ZXIgd2hpY2ggbWVhbCB3b3VsZCB5b3UgbGlrZSB0byB0cmFpbj8iLCJhciI6Itiq2K3YqCDYqtmF2LHZitmG2YMg2YrZg9mI2YYg2KjYudivINin2YTZiNis2KjYqSDYp9mE2YPYp9mF2J8ifSwiY2hvaWNlcyI6WyJtZWFsLTEiLCJtZWFsLTIiLCJtZWFsLTMiLCJtZWFsLTQiLCJtZWFsLTUiLCJiZWZvcmUtZmlyc3QiLCJuby1maXhlZC10aW1lIl0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkFmdGVyIG1lYWwge251bWJlcn0iLCJhciI6Itin2YTZiNis2KjYqSDYsdmC2YUge251bWJlcn0ifSx7ImVuIjoiQWZ0ZXIgbWVhbCB7bnVtYmVyfSIsImFyIjoi2KfZhNmI2KzYqNipINix2YLZhSB7bnVtYmVyfSJ9LHsiZW4iOiJBZnRlciBtZWFsIHtudW1iZXJ9IiwiYXIiOiLYp9mE2YjYrNio2Kkg2LHZgtmFIHtudW1iZXJ9In0seyJlbiI6IkFmdGVyIG1lYWwge251bWJlcn0iLCJhciI6Itin2YTZiNis2KjYqSDYsdmC2YUge251bWJlcn0ifSx7ImVuIjoiQmVmb3JlIHRoZSBmaXJzdCBtZWFsIiwiYXIiOiLZgtio2YQg2KPZiNmEINmI2KzYqNipIn0seyJlbiI6IkkgZG9uJ3QgaGF2ZSBhIGZpeGVkIHRpbWUiLCJhciI6ItmF2LnZhtiv2YrYtCDZhdmK2LnYp9ivINir2KfYqNiqIn1dLCJkZXJpdmVkT3B0aW9ucyI6eyJzb3VyY2VRdWVzdGlvbklkIjoiTjA3Lm1lYWxfY291bnQiLCJmaXhlZENob2ljZXMiOlsiYmVmb3JlLWZpcnN0Iiwibm8tZml4ZWQtdGltZSJdfX0seyJpZCI6Ik4wOCIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJzaW5nbGVDaG9pY2UiLCJyZXF1aXJlZCI6ZmFsc2UsImxhYmVsIjp7ImVuIjoiV2hhdOKAmXMgeW91ciBmb29kIGJ1ZGdldD8iLCJhciI6ItmF2YrYstin2YbZitiq2YMg2YTZhNij2YPZhCDYudin2YXZhNipINil2LLYp9mK2J8ifSwiY2hvaWNlcyI6WyJsb3ciLCJtZWRpdW0iLCJoaWdoIl0sIm9wdGlvbkxhYmVscyI6W3siZW4iOiJMb3cgYnVkZ2V0IiwiYXIiOiLZhdmK2LLYp9mG2YrYqSDZgtmE2YrZhNipIn0seyJlbiI6Ik1lZGl1bSBidWRnZXQiLCJhciI6ItmF2YrYstin2YbZitipINmF2KrZiNiz2LfYqSJ9LHsiZW4iOiJIaWdoIGJ1ZGdldCIsImFyIjoi2YXZitiy2KfZhtmK2Kkg2LnYp9mE2YrYqSJ9XX0seyJpZCI6Ik4wOC5mb29kcyIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJtdWx0aUNob2ljZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJXaGF04oCZcyB5b3VyIGZvb2QgYnVkZ2V0PyIsImFyIjoi2YXZitiy2KfZhtmK2KrZgyDZhNmE2KPZg9mEINi52KfZhdmE2Kkg2KXYstin2YrYnyJ9LCJjaG9pY2VzIjpbImxvdzpjb3R0YWdlLWNoZWVzZSIsImxvdzpwbGFudC1wcm90ZWluIiwibG93OmVnZ3MiLCJsb3c6YmFsYWRpLWJyZWFkIiwibWVkaXVtOmVnZ3MiLCJtZWRpdW06Y2hpY2tlbiIsIm1lZGl1bTptZWF0IiwibWVkaXVtOnRvYXN0IiwibWVkaXVtOmZpc2giLCJoaWdoOnNhbG1vbiIsImhpZ2g6c21va2VkLXR1cmtleSIsImhpZ2g6c3RlYWsiLCJoaWdoOnJpYmV5ZSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiQ290dGFnZSBjaGVlc2UiLCJhciI6Itis2KjZhtipINmC2LHZiti0In0seyJlbiI6IlBsYW50IHByb3RlaW4iLCJhciI6Itio2LHZiNiq2YrZhiDZhtio2KfYqtmKIn0seyJlbiI6IkVnZ3MiLCJhciI6Itio2YrYtiJ9LHsiZW4iOiJCYWxhZGkgYnJlYWQiLCJhciI6Iti52YrYtCDYqNmE2K/ZiiJ9LHsiZW4iOiJFZ2dzIiwiYXIiOiLYqNmK2LYifSx7ImVuIjoiQ2hpY2tlbiIsImFyIjoi2YHYsdin2K4ifSx7ImVuIjoiTWVhdCIsImFyIjoi2YTYrdmF2KkifSx7ImVuIjoiVG9hc3QiLCJhciI6Itiq2YjYs9iqIn0seyJlbiI6IkZpc2giLCJhciI6Itiz2YXZgyJ9LHsiZW4iOiJTYWxtb24iLCJhciI6Itiz2KfZhNmF2YjZhiJ9LHsiZW4iOiJTbW9rZWQgdHVya2V5IiwiYXIiOiLYqtix2YPZiiDZhdiv2K7ZhiJ9LHsiZW4iOiJTdGVhayIsImFyIjoi2LPYqtmK2YMifSx7ImVuIjoiUmliZXllIiwiYXIiOiLYsdmK2Kgg2KLZiiJ9XSwid2hlbiI6eyJtb2RlIjoiYW55IiwiY29uZGl0aW9ucyI6W3sicXVlc3Rpb25JZCI6Ik4wOCIsIm9wZXJhdG9yIjoiZXF1YWxzIiwidmFsdWUiOiJsb3cifSx7InF1ZXN0aW9uSWQiOiJOMDgiLCJvcGVyYXRvciI6ImVxdWFscyIsInZhbHVlIjoibWVkaXVtIn0seyJxdWVzdGlvbklkIjoiTjA4Iiwib3BlcmF0b3IiOiJlcXVhbHMiLCJ2YWx1ZSI6ImhpZ2gifV19fSx7ImlkIjoiTjA5Lmxpa2VkIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiRm9vZHMgeW91IGxpa2UiLCJhciI6Itin2YTYo9mD2YQg2KfZhNmE2Yog2KjYqtit2KjZhyJ9fSx7ImlkIjoiTjA5LmRpc2xpa2VkIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNob3J0VGV4dCIsInJlcXVpcmVkIjpmYWxzZSwiY2hhckxpbWl0IjoxNTAsImxhYmVsIjp7ImVuIjoiRm9vZHMgeW91IGRpc2xpa2UiLCJhciI6Itin2YTYo9mD2YQg2KfZhNmE2Yog2KjYqtmD2LHZh9mHIn19LHsiaWQiOiJOMTAiLCJzZWN0aW9uSWQiOiJudXRyaXRpb24iLCJ0eXBlIjoic2luZ2xlQ2hvaWNlIiwicmVxdWlyZWQiOmZhbHNlLCJsYWJlbCI6eyJlbiI6IldvdWxkIHlvdSByYXRoZXIgd2VpZ2ggZm9vZCBiZWZvcmUgb3IgYWZ0ZXIgY29va2luZz8iLCJhciI6Itiq2K3YqCDYqtmI2LLZhiDYo9mD2YTZgyDZgtio2YQg2KfZhNi32KjYriDZiNmE2Kcg2KjYudiv2YfYnyJ9LCJjaG9pY2VzIjpbImJlZm9yZSIsImFmdGVyIiwibm9fcHJlZmVyZW5jZSJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiQmVmb3JlIGNvb2tpbmciLCJhciI6ItmC2KjZhCDYp9mE2LfYqNiuIn0seyJlbiI6IkFmdGVyIGNvb2tpbmciLCJhciI6Itio2LnYryDYp9mE2LfYqNiuIn0seyJlbiI6Ik5vIHByZWZlcmVuY2UiLCJhciI6ItmF2LnZhtiv2YrYtCDYqtmB2LbZitmEIn1dfSx7ImlkIjoiTjExIiwic2VjdGlvbklkIjoibnV0cml0aW9uIiwidHlwZSI6InNsaWRlciIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJIb3cgaHVuZ3J5IGRvIHlvdSBmZWVsLCBmcm9tIDAgdG8gMTA/IiwiYXIiOiLYqNiq2YLZitmR2YUg2KXYrdiz2KfYs9mDINio2KfZhNis2YjYuSDZg9in2YUg2YXZhiAxMNifIn0sInZhbGlkYXRpb24iOnsibWluIjowLCJtYXgiOjEwLCJzdGVwIjoxfSwibGFiZWxzIjp7Im1pbmltdW0iOnsiZW4iOiJJIGJhcmVseSBmZWVsIGh1bmdyeSIsImFyIjoi2YXYtCDYqNis2YjYuSDYqtmC2LHZitio2YvYpyJ9LCJtaWRkbGUiOnsiZW4iOiJNb2RlcmF0ZSBodW5nZXIiLCJhciI6Itis2YjYuSDZhdiq2YjYs9i3In0sIm1heGltdW0iOnsiZW4iOiJWZXJ5IHN0cm9uZyBodW5nZXIiLCJhciI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9fSwiZmVlZGJhY2tCYW5kcyI6W3sibWluIjowLCJtYXgiOjIsInRleHQiOiLYpdit2LPYp9izINmC2YTZitmEINis2K/Zi9inINio2KfZhNis2YjYuSJ9LHsibWluIjozLCJtYXgiOjQsInRleHQiOiLYrNmI2Lkg2K7ZgdmK2YEifSx7Im1pbiI6NSwibWF4Ijo2LCJ0ZXh0Ijoi2KzZiNi5INmF2KrZiNiz2LcifSx7Im1pbiI6NywibWF4Ijo4LCJ0ZXh0Ijoi2KzZiNi5INmF2LHYqtmB2LkifSx7Im1pbiI6OSwibWF4IjoxMCwidGV4dCI6Itis2YjYuSDYtNiv2YrYryDYrNiv2YvYpyJ9XX0seyJpZCI6Ik4xMiIsInNlY3Rpb25JZCI6Im51dHJpdGlvbiIsInR5cGUiOiJpbWFnZUNob2ljZSIsInJlcXVpcmVkIjpmYWxzZSwibGFiZWwiOnsiZW4iOiJDaG9vc2UgdGhlIGJvZHktZmF0IHJlZmVyZW5jZSB0aGF0IG1vc3QgY2xvc2VseSByZXNlbWJsZXMgeW91ciBib2R5IHNoYXBlLiIsImFyIjoi2KfYrtiq2KfYsSDYo9mC2LHYqCDZhtiz2KjYqSDYr9mH2YjZhiDZhNi02YPZhCDYrNiz2YXZgyJ9LCJjaG9pY2VzIjpbIm1hbGUtMTAiLCJtYWxlLTEyIiwibWFsZS0xNSIsIm1hbGUtMTgiLCJtYWxlLTIwIiwibWFsZS0yMiIsIm1hbGUtMjUiLCJtYWxlLTI4IiwibWFsZS0zMCIsIm1hbGUtMzIiLCJtYWxlLTM1IiwibWFsZS00MCIsImZlbWFsZS0xOCIsImZlbWFsZS0yMCIsImZlbWFsZS0yMiIsImZlbWFsZS0yNSIsImZlbWFsZS0yOCIsImZlbWFsZS0zMCIsImZlbWFsZS0zMiIsImZlbWFsZS0zNSIsImZlbWFsZS0zOCIsImZlbWFsZS00MCIsImZlbWFsZS00MiIsImZlbWFsZS00NSIsImZlbWFsZS01MCJdLCJvcHRpb25MYWJlbHMiOlt7ImVuIjoiMTAlIiwiYXIiOiIxMCUifSx7ImVuIjoiMTIlIiwiYXIiOiIxMiUifSx7ImVuIjoiMTUlIiwiYXIiOiIxNSUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiMTglIiwiYXIiOiIxOCUifSx7ImVuIjoiMjAlIiwiYXIiOiIyMCUifSx7ImVuIjoiMjIlIiwiYXIiOiIyMiUifSx7ImVuIjoiMjUlIiwiYXIiOiIyNSUifSx7ImVuIjoiMjglIiwiYXIiOiIyOCUifSx7ImVuIjoiMzAlIiwiYXIiOiIzMCUifSx7ImVuIjoiMzIlIiwiYXIiOiIzMiUifSx7ImVuIjoiMzUlIiwiYXIiOiIzNSUifSx7ImVuIjoiMzglIiwiYXIiOiIzOCUifSx7ImVuIjoiNDAlIiwiYXIiOiI0MCUifSx7ImVuIjoiNDIlIiwiYXIiOiI0MiUifSx7ImVuIjoiNDUlIiwiYXIiOiI0NSUifSx7ImVuIjoiNTAlIiwiYXIiOiI1MCUifV0sImFzc2V0UmVmZXJlbmNlcyI6WyIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0xMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTE1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMTgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yMC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMjUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0yOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L21hbGUtMzIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvbWFsZS0zNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9tYWxlLTQwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0xOC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjAud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTIyLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0yNS53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMjgud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTMwLndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS0zMi53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtMzUud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTM4LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS00MC53ZWJwIiwiL2ltYWdlcy9ib2R5LWZhdC9mZW1hbGUtNDIud2VicCIsIi9pbWFnZXMvYm9keS1mYXQvZmVtYWxlLTQ1LndlYnAiLCIvaW1hZ2VzL2JvZHktZmF0L2ZlbWFsZS01MC53ZWJwIl19XSwiZGVhZGxpbmVEYXlzIjozfQ==', 'base64'),
    'UTF8'
  )::jsonb;
begin
  if current_terms is not null
    and not exists (select 1 from app_private.platform_master_intake_templates where version_number = 1) then
    insert into app_private.platform_master_intake_templates (
      version_number, name, definition, status, terms_policy_version, created_by, published_at
    ) values (
      1, 'Your First Step', master_def, 'published', current_terms, null, clock_timestamp()
    );
  end if;
end;
$$;

-- Guard: a weekly check-in form can NEVER be designated as the default onboarding form.
create or replace function app_private.f15_guard_default_onboarding_no_weekly_checkin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from app_private.form_assignment_policies p
    where p.workspace_id = new.workspace_id
      and p.form_id = new.form_id
      and p.trigger_kind = 'weekly_checkin'
  ) then
    raise exception 'weekly_checkin_cannot_be_default_onboarding' using errcode = '23514';
  end if;
  return new;
end;
$$;

alter function app_private.f15_guard_default_onboarding_no_weekly_checkin() owner to postgres;
revoke all on function app_private.f15_guard_default_onboarding_no_weekly_checkin() from public, anon, authenticated, service_role;

drop trigger if exists workspace_default_onboarding_no_weekly_checkin on public.workspace_default_onboarding_forms;
create trigger workspace_default_onboarding_no_weekly_checkin
  before insert or update on public.workspace_default_onboarding_forms
  for each row execute function app_private.f15_guard_default_onboarding_no_weekly_checkin();

-- Reverse guard: a form currently designated as default onboarding cannot become a weekly check-in.
create or replace function app_private.f15_guard_weekly_checkin_not_default()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.trigger_kind = 'weekly_checkin'
    and exists (
      select 1
      from public.workspace_default_onboarding_forms d
      where d.workspace_id = new.workspace_id
        and d.form_id = new.form_id
    ) then
    raise exception 'default_onboarding_cannot_be_weekly_checkin' using errcode = '23514';
  end if;
  return new;
end;
$$;

alter function app_private.f15_guard_weekly_checkin_not_default() owner to postgres;
revoke all on function app_private.f15_guard_weekly_checkin_not_default() from public, anon, authenticated, service_role;

drop trigger if exists form_assignment_policies_no_default_weekly_checkin on app_private.form_assignment_policies;
create trigger form_assignment_policies_no_default_weekly_checkin
  before insert or update on app_private.form_assignment_policies
  for each row execute function app_private.f15_guard_weekly_checkin_not_default();

-- Provision a new workspace with its own independent, published copy of the latest Master Intake.
-- Idempotent and concurrency-safe via advisory lock. Never mutates existing defaults or master.
create or replace function app_private.provision_workspace_master_intake(
  p_workspace_id uuid,
  p_actor_user_id uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_form uuid;
  master_row app_private.platform_master_intake_templates%rowtype;
  current_terms text;
  effective_actor uuid;
  new_form_id uuid;
begin
  if p_workspace_id is null then
    return null;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f15-default-onboarding:' || p_workspace_id::text, 0)
  );

  select d.form_id into existing_form
  from public.workspace_default_onboarding_forms d
  where d.workspace_id = p_workspace_id;
  if existing_form is not null then
    return existing_form;
  end if;

  select p.first_form_id into existing_form
  from app_private.workspace_onboarding_provisioning p
  where p.workspace_id = p_workspace_id;
  if existing_form is not null then
    return existing_form;
  end if;

  select m.* into master_row
  from app_private.platform_master_intake_templates m
  where m.status = 'published'
  order by m.version_number desc
  limit 1;
  if not found then
    return null;
  end if;

  current_terms := app_private.f15_latest_published_terms_version();
  if current_terms is null then
    return null;
  end if;

  select coalesce(p_actor_user_id, w.created_by) into effective_actor
  from public.workspaces w
  where w.id = p_workspace_id;
  if effective_actor is null then
    return null;
  end if;

  new_form_id := pg_catalog.gen_random_uuid();

  insert into public.forms (id, workspace_id, name)
  values (new_form_id, p_workspace_id, master_row.name);

  insert into public.form_versions (
    workspace_id, form_id, version_number, terms_policy_version,
    policy_kind, definition, status, published_at
  ) values (
    p_workspace_id, new_form_id, 1, current_terms,
    'terms', master_row.definition, 'published', clock_timestamp()
  );

  insert into app_private.workspace_onboarding_provisioning (workspace_id, first_form_id)
  values (p_workspace_id, new_form_id)
  on conflict (workspace_id) do nothing;

  insert into public.workspace_default_onboarding_forms (workspace_id, form_id, selected_by)
  values (p_workspace_id, new_form_id, effective_actor)
  on conflict (workspace_id) do nothing;

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    effective_actor,
    'workspace.master_intake_provisioned',
    'forms',
    new_form_id,
    p_workspace_id,
    jsonb_build_object(
      'master_version', master_row.version_number,
      'terms_policy_version', current_terms,
      'form_version_number', 1
    )
  );

  return new_form_id;
end;
$$;

alter function app_private.provision_workspace_master_intake(uuid, uuid) owner to postgres;
revoke all on function app_private.provision_workspace_master_intake(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app_private.workspaces_provision_master_intake_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.provision_workspace_master_intake(new.id, new.created_by);
  return new;
end;
$$;

alter function app_private.workspaces_provision_master_intake_trigger() owner to postgres;
revoke all on function app_private.workspaces_provision_master_intake_trigger() from public, anon, authenticated, service_role;

drop trigger if exists workspaces_provision_master_intake on public.workspaces;
create trigger workspaces_provision_master_intake
  after insert on public.workspaces
  for each row execute function app_private.workspaces_provision_master_intake_trigger();

-- PO-only RPC: read current global Master Intake state & history.
create or replace function public.read_platform_master_intake()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  pub_row app_private.platform_master_intake_templates%rowtype;
  draft_row app_private.platform_master_intake_templates%rowtype;
  history_json jsonb;
  pub_json jsonb := null;
  draft_json jsonb := null;
begin
  if auth.uid() is null or not app_private.is_platform_owner() then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select * into pub_row
  from app_private.platform_master_intake_templates
  where status = 'published'
  order by version_number desc
  limit 1;
  if found then
    pub_json := jsonb_build_object(
      'versionNumber', pub_row.version_number,
      'name', pub_row.name,
      'definition', pub_row.definition,
      'status', pub_row.status,
      'termsPolicyVersion', pub_row.terms_policy_version,
      'publishedAt', pub_row.published_at,
      'updatedAt', pub_row.updated_at
    );
  end if;

  select * into draft_row
  from app_private.platform_master_intake_templates
  where status = 'draft'
  order by version_number desc
  limit 1;
  if found then
    draft_json := jsonb_build_object(
      'versionNumber', draft_row.version_number,
      'name', draft_row.name,
      'definition', draft_row.definition,
      'status', draft_row.status,
      'termsPolicyVersion', draft_row.terms_policy_version,
      'publishedAt', null,
      'updatedAt', draft_row.updated_at
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'versionNumber', m.version_number,
    'name', m.name,
    'status', m.status,
    'termsPolicyVersion', m.terms_policy_version,
    'publishedAt', m.published_at,
    'updatedAt', m.updated_at,
    'questionCount', jsonb_array_length(coalesce(m.definition->'questions', '[]'::jsonb))
  ) order by m.version_number desc), '[]'::jsonb) into history_json
  from app_private.platform_master_intake_templates m;

  return jsonb_build_object(
    'status', 'ok',
    'currentTermsPolicyVersion', app_private.f15_latest_published_terms_version(),
    'published', pub_json,
    'draft', draft_json,
    'history', history_json
  );
end;
$$;

alter function public.read_platform_master_intake() owner to postgres;
revoke all on function public.read_platform_master_intake() from public, anon, service_role;
grant execute on function public.read_platform_master_intake() to authenticated;

-- PO-only RPC: create or update the draft Master Intake version (idempotent, optimistic lock).
create or replace function public.save_platform_master_intake_draft(
  p_expected_version integer,
  p_name text,
  p_definition jsonb,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  hash text;
  cached jsonb;
  latest_pub integer;
  existing_draft app_private.platform_master_intake_templates%rowtype;
  target_version integer;
  target_id uuid;
  current_terms text;
  clean_name text := btrim(coalesce(p_name, ''));
  res jsonb;
begin
  if actor_id is null or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if p_request_id is null or clean_name = '' or char_length(clean_name) > 120 or p_definition is null then
    return jsonb_build_object('status', 'invalid');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f15-platform-master-intake', 0)
  );

  hash := pg_catalog.md5(coalesce(p_expected_version::text, '') || ':' || clean_name || ':' || p_definition::text);
  select r.result into cached
  from app_private.platform_master_intake_requests r
  where r.actor_user_id = actor_id and r.request_id = p_request_id;
  if found then
    return cached;
  end if;

  if not app_private.f15_valid_builder_definition(p_definition, true)
    or not app_private.f15_builder_dependencies_valid(p_definition) then
    return jsonb_build_object('status', 'invalid');
  end if;

  current_terms := app_private.f15_latest_published_terms_version();
  if current_terms is null then
    return jsonb_build_object('status', 'unavailable');
  end if;

  select coalesce(max(version_number), 0) into latest_pub
  from app_private.platform_master_intake_templates
  where status = 'published';

  select * into existing_draft
  from app_private.platform_master_intake_templates
  where status = 'draft'
  order by version_number desc
  limit 1;

  if found then
    if p_expected_version is distinct from existing_draft.version_number then
      return jsonb_build_object('status', 'conflict');
    end if;
    update app_private.platform_master_intake_templates
    set name = clean_name,
        definition = p_definition,
        terms_policy_version = current_terms,
        created_by = actor_id,
        updated_at = clock_timestamp()
    where version_number = existing_draft.version_number
    returning id into target_id;
    target_version := existing_draft.version_number;
  else
    if p_expected_version is distinct from latest_pub then
      return jsonb_build_object('status', 'conflict');
    end if;
    target_version := latest_pub + 1;
    insert into app_private.platform_master_intake_templates (
      version_number, name, definition, status, terms_policy_version, created_by
    ) values (
      target_version, clean_name, p_definition, 'draft', current_terms, actor_id
    )
    returning id into target_id;
  end if;

  res := jsonb_build_object(
    'status', 'ok',
    'versionNumber', target_version,
    'name', clean_name,
    'termsPolicyVersion', current_terms
  );

  insert into app_private.platform_master_intake_requests (
    actor_user_id, request_id, operation, payload_hash, result
  ) values (
    actor_id, p_request_id, 'save_draft', hash, res
  );

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    actor_id,
    'platform.master_intake_draft_saved',
    'platform_master_intake_templates',
    target_id,
    null,
    jsonb_build_object('version_number', target_version, 'terms_policy_version', current_terms)
  );

  return res;
end;
$$;

alter function public.save_platform_master_intake_draft(integer, text, jsonb, uuid) owner to postgres;
revoke all on function public.save_platform_master_intake_draft(integer, text, jsonb, uuid) from public, anon, service_role;
grant execute on function public.save_platform_master_intake_draft(integer, text, jsonb, uuid) to authenticated;

-- PO-only RPC: publish the current draft Master Intake version (idempotent, never touches workspaces).
create or replace function public.publish_platform_master_intake(
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  cached jsonb;
  draft_row app_private.platform_master_intake_templates%rowtype;
  current_terms text;
  res jsonb;
begin
  if actor_id is null or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if p_request_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f15-platform-master-intake', 0)
  );

  select r.result into cached
  from app_private.platform_master_intake_requests r
  where r.actor_user_id = actor_id and r.request_id = p_request_id;
  if found then
    return cached;
  end if;

  select * into draft_row
  from app_private.platform_master_intake_templates
  where status = 'draft'
  order by version_number desc
  limit 1;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;

  current_terms := app_private.f15_latest_published_terms_version();
  if current_terms is null then
    return jsonb_build_object('status', 'unavailable');
  end if;

  update app_private.platform_master_intake_templates
  set status = 'published',
      terms_policy_version = current_terms,
      published_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where version_number = draft_row.version_number;

  res := jsonb_build_object(
    'status', 'ok',
    'versionNumber', draft_row.version_number,
    'name', draft_row.name,
    'termsPolicyVersion', current_terms
  );

  insert into app_private.platform_master_intake_requests (
    actor_user_id, request_id, operation, payload_hash, result
  ) values (
    actor_id, p_request_id, 'publish', pg_catalog.md5(draft_row.version_number::text), res
  );

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    actor_id,
    'platform.master_intake_published',
    'platform_master_intake_templates',
    draft_row.id,
    null,
    jsonb_build_object('version_number', draft_row.version_number, 'terms_policy_version', current_terms)
  );

  return res;
end;
$$;

alter function public.publish_platform_master_intake(uuid) owner to postgres;
revoke all on function public.publish_platform_master_intake(uuid) from public, anon, service_role;
grant execute on function public.publish_platform_master_intake(uuid) to authenticated;

-- Upgrade ONLY the two new acceptance workspaces (Cairo & Alexandria) to a new published v3
-- carrying the restored 37-question Master Intake. Existing v1/v2 versions & assignment snapshots
-- remain untouched. Legacy workspaces are NOT touched.
do $$
declare
  master_row app_private.platform_master_intake_templates%rowtype;
  current_terms text := app_private.f15_latest_published_terms_version();
  target record;
  next_ver integer;
begin
  select * into master_row
  from app_private.platform_master_intake_templates
  where status = 'published'
  order by version_number desc
  limit 1;
  if not found or current_terms is null then
    return;
  end if;

  for target in
    select d.workspace_id, d.form_id
    from public.workspace_default_onboarding_forms d
    where d.workspace_id in (
      '5c080f39-d575-45c9-bace-1412ecc85427'::uuid,
      'e6e876b0-3dae-480c-ad89-d48ca93a5bb1'::uuid
    )
  loop
    if not exists (
      select 1 from public.form_versions v
      where v.workspace_id = target.workspace_id
        and v.form_id = target.form_id
        and v.definition = master_row.definition
        and v.status = 'published'
    ) then
      select coalesce(max(v.version_number), 0) + 1 into next_ver
      from public.form_versions v
      where v.workspace_id = target.workspace_id
        and v.form_id = target.form_id;

      insert into public.form_versions (
        workspace_id, form_id, version_number, terms_policy_version,
        policy_kind, definition, status, published_at
      ) values (
        target.workspace_id, target.form_id, next_ver, current_terms,
        'terms', master_row.definition, 'published', clock_timestamp()
      );
    end if;
  end loop;
end;
$$;
