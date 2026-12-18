-- PB9 delta: include package copy in the existing registration-open RPC.
grant create on schema public to branding_definer;
grant branding_definer to postgres;
grant execute on function public.registration_link_package_description(text)
  to branding_definer;
set role branding_definer;
grant execute on function public.registration_link_open(text) to branding_definer;

create or replace function public.registration_link_open(token text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  render_handle text;
  identity jsonb;
  package_projection jsonb;
begin
  result := public.registration_link_open_f10_base(token);
  if result->>'status' is distinct from 'valid' then
    return result;
  end if;

  render_handle := result->>'render_handle';
  if render_handle is not null then
    select jsonb_build_object(
        'name', versions.fields->'name',
        'color', versions.fields->'color',
        'bannerAlt', versions.fields->'bannerAlt',
        'logo', exists (
          select 1 from app_private.branding_published_assets assets
          where assets.workspace_id = versions.workspace_id
            and assets.version_id = versions.id and assets.slot = 'logo'
        ),
        'banner', exists (
          select 1 from app_private.branding_published_assets assets
          where assets.workspace_id = versions.workspace_id
            and assets.version_id = versions.id and assets.slot = 'banner'
        )
      )
      into identity
      from app_private.branding_render_handles handles
      join public.registration_links links
        on links.id = handles.link_id and links.workspace_id = handles.workspace_id
      join app_private.branding_published_versions versions
        on versions.workspace_id = handles.workspace_id
          and versions.id = handles.version_id
      where links.token_hash = encode(extensions.digest(token, 'sha256'), 'hex')
        and handles.handle_hash = encode(extensions.digest(render_handle, 'sha256'), 'hex')
        and handles.expires_at > statement_timestamp();
    if identity is null then
      result := result - 'render_handle';
    else
      result := result || jsonb_build_object('branding', identity);
    end if;
  end if;

  package_projection := public.registration_link_package_description(token);
  if package_projection->>'status' = 'ok' then
    result := result || jsonb_build_object(
      'package', jsonb_build_object(
        'name_ar', package_projection->'name_ar',
        'name_en', package_projection->'name_en',
        'description_ar', package_projection->'description_ar',
        'description_en', package_projection->'description_en'
      )
    );
  end if;
  return result;
end
$$;
revoke all on function public.registration_link_open(text) from public, anon, authenticated, service_role, branding_proxy, branding_validator, branding_definer;
grant execute on function public.registration_link_open(text) to anon, authenticated;
reset role;
revoke branding_definer from postgres;
revoke create on schema public from branding_definer;
