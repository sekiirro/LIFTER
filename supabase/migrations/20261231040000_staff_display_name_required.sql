alter table public.staff_profiles
  alter column display_name set not null;

create or replace function app_private.guard_staff_display_name()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.display_name is null then
      new.display_name_version := 1;
      return new;
    end if;
    new.display_name := app_private.normalize_staff_display_name(new.display_name);
    if not app_private.staff_display_name_is_valid(new.display_name) then
      raise exception 'staff_display_name_invalid' using errcode = '22023';
    end if;
    new.display_name_version := 1;
  else
    if new.user_id is distinct from old.user_id
      or new.role is distinct from old.role
      or new.created_at is distinct from old.created_at then
      new.display_name := old.display_name;
      new.display_name_version := old.display_name_version;
    elsif new.display_name is distinct from old.display_name then
      if new.display_name is null then
        new.display_name_version := old.display_name_version + 1;
        return new;
      end if;
      new.display_name := app_private.normalize_staff_display_name(new.display_name);
      if not app_private.staff_display_name_is_valid(new.display_name) then
        raise exception 'staff_display_name_invalid' using errcode = '22023';
      end if;
      new.display_name_version := old.display_name_version + 1;
    else
      new.display_name_version := old.display_name_version;
    end if;
  end if;
  return new;
end;
$$;
