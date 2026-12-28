-- Takes out 20270310100000_po_finance: seven functions and four helpers. No table was added and no row is changed, so nothing is lost.
begin;
drop function if exists public.po_finance_values(jsonb), public.po_finance_salaries(date, jsonb), public.po_finance_pay(date, jsonb), public.po_finance_people(date), public.po_finance_year(date), public.po_finance_open(), public.po_finance_month(date);
drop function if exists app_private.po_step_key(uuid, text), app_private.po_money_names(uuid[]), app_private.po_plan_steps(uuid[]), app_private.po_money_lines(date, date);
delete from supabase_migrations.schema_migrations where version = '20270310100000';
notify pgrst, 'reload schema';
commit;
